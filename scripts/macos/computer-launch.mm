#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <node_api.h>
#include <chrono>
#include <condition_variable>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

// Public NSWorkspace APIs only. No global input, app activation, AppleScript,
// shell launch, arbitrary arguments, URLs, environment, or foreground fallback.
struct LaunchState {
  std::mutex mutex; std::condition_variable wake;
  bool cancelled=false, dispatched=false, finished=false, settled=false;
  int pid=0, foregroundBefore=0, foregroundAfter=0;
  std::string code="launch_unavailable", reason, path, bundle;
  NSArray<NSString*>* candidates=@[];
};
struct LaunchJob {
  napi_async_work work=nullptr; napi_deferred deferred=nullptr;
  std::string id, bundle, path; int timeout=15000;
  std::shared_ptr<LaunchState> state=std::make_shared<LaunchState>();
};
static std::mutex launchesMutex;
static std::map<std::string,std::weak_ptr<LaunchState>> launches;
static std::string value(NSString* text) { return text ? std::string(text.UTF8String ?: "") : ""; }
static NSString* string(const std::string& text) { return [NSString stringWithUTF8String:text.c_str()]; }
static NSString* canonical(NSURL* url) { return url.fileURL ? url.URLByResolvingSymlinksInPath.URLByStandardizingPath.path : nil; }
static std::string property(napi_env env,napi_value object,const char* key) {
  napi_value item; size_t size=0;
  if(napi_get_named_property(env,object,key,&item)!=napi_ok || napi_get_value_string_utf8(env,item,nullptr,0,&size)!=napi_ok || size>4096)return "";
  std::string output(size+1,'\0');
  napi_get_value_string_utf8(env,item,output.data(),output.size(),&size);output.resize(size);return output;
}
static void executeLaunch(napi_env,void* raw) {
 @autoreleasepool {
  auto* job=static_cast<LaunchJob*>(raw);auto state=job->state;
  const auto deadline=std::chrono::steady_clock::now()+std::chrono::milliseconds(job->timeout);
  {std::lock_guard<std::mutex> guard(state->mutex);if(state->cancelled){state->code="launch_cancelled_before_dispatch";state->reason="启动投递前已取消，未启动。";return;}}
  // Discovery happens before dispatch, and includes all installed copies and
  // every running instance. Never silently substitute another bundle URL.
  NSString* bundle=string(job->bundle);
  NSMutableSet<NSString*>* paths=[NSMutableSet set];
  for(NSURL* url in [NSWorkspace.sharedWorkspace URLsForApplicationsWithBundleIdentifier:bundle]) {
    NSString* path=canonical(url);if(path)[paths addObject:path];
  }
  for(NSRunningApplication* running in NSWorkspace.sharedWorkspace.runningApplications) {
    if([running.bundleIdentifier isEqualToString:bundle]) { NSString* path=canonical(running.bundleURL);if(path)[paths addObject:path]; }
  }
  NSString* selected=nil;
  if(!job->path.empty()) {
    NSURL* requested=[NSURL fileURLWithPath:string(job->path)];selected=canonical(requested);
    NSBundle* app=selected ? [NSBundle bundleWithPath:selected] : nil;
    if(![requested.path isAbsolutePath] || ![selected.pathExtension isEqualToString:@"app"] || ![app.bundleIdentifier isEqualToString:bundle]) {
      state->code="application_identity_mismatch";state->reason="准确应用路径与已发现的 bundle_id 不匹配，未启动。";return;
    }
    // The host accepts paths only from its fresh list_apps result; native code
    // independently checks bundle identity instead of accepting a shell path.
    [paths addObject:selected];
  } else if(paths.count==1) selected=paths.anyObject;
  else {
    state->candidates=[[paths allObjects] sortedArrayUsingSelector:@selector(compare:)];
    state->code=paths.count ? "application_ambiguous" : "application_not_found";
    state->reason=paths.count ? "存在多个同 bundle 的应用副本，请用 apps 返回的准确 launch_path 重新选择；未启动。" : "没有找到可验证的应用 URL，未启动。";return;
  }
  state->path=value(selected);state->bundle=job->bundle;
  NSMutableArray<NSRunningApplication*>* exact=[NSMutableArray array];
  for(NSRunningApplication* running in NSWorkspace.sharedWorkspace.runningApplications)
    if([running.bundleIdentifier isEqualToString:bundle] && [canonical(running.bundleURL) isEqualToString:selected])[exact addObject:running];
  if(exact.count) {
    state->code=exact.count==1 ? "application_already_running" : "application_ambiguous";
    if(exact.count==1)state->pid=exact.firstObject.processIdentifier;
    state->reason=exact.count==1 ? "准确应用已运行；仅返回 PID，未激活或重新打开。" : "准确应用副本存在多个运行实例，请选择 PID；未激活或重新打开。";return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    std::lock_guard<std::mutex> guard(state->mutex);
    if(state->cancelled || std::chrono::steady_clock::now()>=deadline) {
      state->code=state->cancelled ? "launch_cancelled_before_dispatch" : "launch_timeout_before_dispatch";
      state->reason="启动投递前已取消或超时，未启动。";state->finished=true;state->wake.notify_all();return;
    }
    NSWorkspaceOpenConfiguration* config=[NSWorkspaceOpenConfiguration configuration];
    config.activates=NO;
    config.allowsRunningApplicationSubstitution=NO;
    config.createsNewApplicationInstance=NO;
    config.promptsUserIfNeeded=NO;
    config.addsToRecentItems=NO;
    state->foregroundBefore=NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
    state->dispatched=true;
    [NSWorkspace.sharedWorkspace openApplicationAtURL:[NSURL fileURLWithPath:selected] configuration:config completionHandler:^(NSRunningApplication* app,NSError* error) {
      std::lock_guard<std::mutex> completeGuard(state->mutex);
      // A late callback only owns shared state; the N-API job may already have
      // completed after its bounded deadline, so it never touches JS or a job.
      if(state->settled)return;
      state->foregroundAfter=NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
      if(app && !error && [app.bundleIdentifier isEqualToString:bundle] && [canonical(app.bundleURL) isEqualToString:selected]) {
        state->pid=app.processIdentifier;state->code="application_started";
        state->reason="已向准确应用 URL 投递后台启动，请观察返回的 PID 和窗口验证结果。";
        if(state->foregroundAfter==state->pid && state->foregroundBefore!=state->pid) {
          state->code="launch_focus_changed";state->reason="系统按不激活方式启动，但目标应用随后成为前台；停止进一步输入，不自动切回或重试。";
        }
      } else {
        state->code="launch_result_uncertain";
        state->reason=value(error.localizedDescription ?: @"后台启动回报的应用身份不匹配；结果未确认，不自动重试。");
      }
      state->finished=true;state->wake.notify_all();
    }];
  });
  std::unique_lock<std::mutex> guard(state->mutex);
  state->wake.wait_until(guard,deadline,[&]{return state->cancelled || state->finished;});
  if(state->cancelled) {
    state->code=state->dispatched ? "launch_cancelled_after_dispatch" : "launch_cancelled_before_dispatch";
    state->reason=state->dispatched ? "启动投递后已取消，应用可能已启动；请先重新发现 PID 和窗口，不自动重试。" : "启动投递前已取消，未启动。";
  } else if(!state->finished) {
    state->code=state->dispatched ? "launch_timeout_after_dispatch" : "launch_timeout_before_dispatch";
    state->reason=state->dispatched ? "后台启动等待超时，应用可能已启动；请先重新发现 PID 和窗口，不自动重试。" : "后台启动尚未投递即超时，未启动。";
    // Prevent a main-queue dispatch which has not run yet from acting later.
    if(!state->dispatched)state->cancelled=true;
  }
  state->settled=true;
 }
}
static void setText(napi_env env,napi_value object,const char* key,const std::string& text) {
  napi_value value;napi_create_string_utf8(env,text.c_str(),text.size(),&value);napi_set_named_property(env,object,key,value);
}
static void setInteger(napi_env env,napi_value object,const char* key,int number) {
  napi_value value;napi_create_int32(env,number,&value);napi_set_named_property(env,object,key,value);
}
// Read the selected browser document on a worker thread. No tab enumeration,
// activation or keystrokes. Only accept one on-screen window with the AX frame.
struct BrowserJob {
  napi_async_work work=nullptr;
  napi_deferred deferred=nullptr;
  std::string bundle, document, direction, expected, expectedPID, expectedWindow;
  std::string role, label, frame, input, outcome;
  std::chrono::steady_clock::time_point created=std::chrono::steady_clock::now();
  int pid=0, window=0;
};
static id readAX(AXUIElementRef element, CFStringRef attribute) {
  CFTypeRef result=nullptr;
  if (AXUIElementCopyAttributeValue(element,attribute,&result)!=kAXErrorSuccess) return nil;
  return CFBridgingRelease(result);
}
static bool axFrame(AXUIElementRef element, CGRect& bounds) {
  id pos=readAX(element,kAXPositionAttribute), size=readAX(element,kAXSizeAttribute);
  return pos && size && CFGetTypeID((__bridge CFTypeRef)pos)==AXValueGetTypeID() &&
    CFGetTypeID((__bridge CFTypeRef)size)==AXValueGetTypeID() &&
    AXValueGetValue((__bridge AXValueRef)pos,kAXValueTypeCGPoint,&bounds.origin) &&
    AXValueGetValue((__bridge AXValueRef)size,kAXValueTypeCGSize,&bounds.size);
}

// An app-scoped hit test locates a candidate without traversing the whole
// document. The point is never clicked. Require the live AX identity, frame,
// containing document and focused window to still match before one AX action.
static std::string performControl(BrowserJob* job, pid_t pid, AXUIElementRef window, NSString* document) {
  const bool field = job->role=="AXTextField" || job->role=="AXSearchField";
  if ((!field && job->role!="AXLink" && job->role!="AXButton") || field!=(!job->input.empty()) ||
      job->label.empty() || ![document hasPrefix:@"https://"]) return "changed";
  int x,y,w,h;
  if (sscanf(job->frame.c_str(),"%d,%d,%d,%d",&x,&y,&w,&h)!=4 || w<=0 || h<=0) return "changed";
  CGRect expected=CGRectMake(x,y,w,h);
  __attribute__((objc_precise_lifetime)) id owner=CFBridgingRelease(AXUIElementCreateApplication(pid));
  AXUIElementRef app=(__bridge AXUIElementRef)owner;
  if (!app) return "changed";
  AXUIElementSetMessagingTimeout(app,0.20);
  AXUIElementRef hit=nullptr;
  if (AXUIElementCopyElementAtPosition(app,CGRectGetMidX(expected),CGRectGetMidY(expected),&hit)!=kAXErrorSuccess ||
      !hit) return "unsupported";
  id node=CFBridgingRelease(hit);
  __attribute__((objc_precise_lifetime)) id candidate=nil;
  const auto deadline=job->created+std::chrono::milliseconds(350);
  for (int i=0; i<22 && node; ++i) {
    if (CFGetTypeID((__bridge CFTypeRef)node)!=AXUIElementGetTypeID() ||
        std::chrono::steady_clock::now()>deadline) return "changed";
    AXUIElementRef element=(__bridge AXUIElementRef)node;
    AXUIElementSetMessagingTimeout(element,0.20);
    NSString* role=readAX(element,kAXRoleAttribute);
    if ([role isEqualToString:@"AXWebArea"]) {
      NSURL* url=readAX(element,kAXURLAttribute);
      if (![url isKindOfClass:NSURL.class]) return "unsupported";
      if (!candidate || ![url.absoluteString isEqualToString:document]) return "changed";
      AXUIElementRef control=(__bridge AXUIElementRef)candidate;
      pid_t controlPID=0;
      CGRect actual;
      if (AXUIElementGetPid(control,&controlPID)!=kAXErrorSuccess || controlPID!=pid ||
          ![readAX(control,kAXWindowAttribute) isEqual:(__bridge id)window] ||
          ![readAX(control,kAXEnabledAttribute) isEqual:@YES] ||
          !axFrame(control,actual) || !CGRectEqualToRect(expected,actual)) return "changed";
      NSString* label=readAX(control,kAXTitleAttribute);
      if (!label.length) label=readAX(control,kAXDescriptionAttribute);
      if (![string(job->label) isEqualToString:label]) return "changed";
      if (field) {
        Boolean writable=false;
        if ([readAX(control,kAXSubroleAttribute) isEqual:@"AXSecureTextField"] ||
            ![readAX(control,kAXValueAttribute) isEqual:@""] ||
            AXUIElementIsAttributeSettable(control,kAXValueAttribute,&writable)!=kAXErrorSuccess ||
            !writable) return "changed";
      } else if (job->role=="AXLink") {
        NSURL* link=readAX(control,kAXURLAttribute);
        if (![link isKindOfClass:NSURL.class] || ![link.scheme isEqualToString:url.scheme] ||
            ![link.host isEqualToString:url.host] || !((!url.port && !link.port) || [link.port isEqual:url.port]) ||
            link.user || link.password) return "unsupported";
      }
      if (![readAX(app,kAXFocusedWindowAttribute) isEqual:(__bridge id)window] ||
          ![document isEqualToString:readAX(window,kAXDocumentAttribute)] ||
          std::chrono::steady_clock::now()>deadline) return "changed";
      const AXError result=field
        ? AXUIElementSetAttributeValue(control,kAXValueAttribute,(__bridge CFStringRef)string(job->input))
        : AXUIElementPerformAction(control,kAXPressAction);
      return result==kAXErrorSuccess ? "accepted" : "uncertain";
    }
    if (!candidate) {
      if ([role isEqualToString:string(job->role)]) candidate=node;
      else if (i>=3 || !([role isEqualToString:@"AXStaticText"] || [role isEqualToString:@"AXImage"] ||
                         [role isEqualToString:@"AXGroup"])) return "changed";
    }
    node=readAX(element,kAXParentAttribute);
  }
  return "unsupported";
}
// Some Chromium pages expose clipped descendants with AXScrollToVisible
// but no scroll area. Only reveal content inside the observed web area.
static bool revealEdge(AXUIElementRef element, bool up, CGRect area, int depth, int& budget,
                       const std::chrono::steady_clock::time_point& deadline, AXUIElementRef window, NSString* document) {
  if (depth>24 || --budget<0 || std::chrono::steady_clock::now()>deadline) return false;
  NSString* role=readAX(element,kAXRoleAttribute);
  if ([role isEqualToString:@"AXWebArea"] || (!CGRectIsEmpty(area) &&
      ([role isEqualToString:@"AXTextField"] || [role isEqualToString:@"AXLink"] ||
       [role isEqualToString:@"AXHeading"] || [role isEqualToString:@"AXButton"]))) {
    CGRect bounds;
    if (!axFrame(element,bounds)) return false;
    if ([role isEqualToString:@"AXWebArea"]) {
      if (!CGRectIsEmpty(area) || CGRectIsEmpty(bounds)) return false;
      area=bounds;
    } else if (bounds.size.width>0 && (up ? CGRectGetMaxY(bounds)<=CGRectGetMinY(area)+1 : CGRectGetMinY(bounds)>=CGRectGetMaxY(area)-1)) {
      if (![document isEqualToString:readAX(window,kAXDocumentAttribute)] || std::chrono::steady_clock::now()>deadline) return false;
      return AXUIElementPerformAction(element,CFSTR("AXScrollToVisible"))==kAXErrorSuccess;
    }
  }
  NSArray* children=readAX(element,kAXChildrenAttribute);
  if (![children isKindOfClass:NSArray.class]) return false;
  for (id child in children) {
    if (budget<=0 || std::chrono::steady_clock::now()>deadline) break;
    if (CFGetTypeID((__bridge CFTypeRef)child)==AXUIElementGetTypeID() &&
        revealEdge((__bridge AXUIElementRef)child,up,area,depth+1,budget,deadline,window,document)) return true;
  }
  return false;
}
static void inspectBrowser(napi_env,void* raw) {
 @autoreleasepool {
  auto* job=static_cast<BrowserJob*>(raw);
  if (!AXIsProcessTrusted()) return;
  NSString* bundle=string(job->bundle);
  if (!bundle.length) {
    NSURL* browser=[NSWorkspace.sharedWorkspace URLForApplicationToOpenURL:[NSURL URLWithString:@"https://example.org/"]];
    if (!browser) return;
    bundle=[NSBundle bundleWithURL:browser].bundleIdentifier;
  }
  if (!bundle.length) return;
  NSArray<NSRunningApplication*>* running=[NSRunningApplication runningApplicationsWithBundleIdentifier:bundle];
  // Independent profiles can have identical display names and bundle IDs.
  // Only the frontmost instance is eligible if more than one is running.
  // The caller still verifies the document, PID and window before mutation.
  NSRunningApplication* selected=running.count==1 ? running.firstObject : NSWorkspace.sharedWorkspace.frontmostApplication;
  if (!selected || ![running containsObject:selected] || selected.terminated) return;
  pid_t pid=selected.processIdentifier;
  AXUIElementRef app=AXUIElementCreateApplication(pid);
  if (!app) return;
  AXUIElementSetMessagingTimeout(app,0.25);
  id win=readAX(app,kAXFocusedWindowAttribute);
  CFRelease(app);
  if (!win || CFGetTypeID((__bridge CFTypeRef)win)!=AXUIElementGetTypeID()) return;
  AXUIElementRef window=(__bridge AXUIElementRef)win;
  AXUIElementSetMessagingTimeout(window,0.25);
  id document=readAX(window,kAXDocumentAttribute);
  if (![document isKindOfClass:NSString.class] || ![document length]) return;
  CGRect frame;
  if (!axFrame(window,frame)) return;
  NSArray* visible=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly,kCGNullWindowID));
  NSString* title=readAX(window,kAXTitleAttribute);
  int match=0, count=0, titled=0, titleCount=0;
  for (NSDictionary* info in visible) {
    if ([info[(id)kCGWindowOwnerPID] intValue]!=pid || [info[(id)kCGWindowLayer] intValue]!=0) continue;
    CGRect bounds;
    if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)info[(id)kCGWindowBounds], &bounds) ||
        !CGRectEqualToRect(bounds,frame)) continue;
    NSString* windowTitle=info[(id)kCGWindowName];
    ++count;
    match=[info[(id)kCGWindowNumber] intValue];
    if ([title isKindOfClass:NSString.class] && title.length && [title isEqualToString:windowTitle]) {
      ++titleCount;
      titled=match;
    }
  }
  // Chrome may decorate the AX title differently from the CG title.
  // Use a title only to disambiguate otherwise identical frames.
  if (count!=1) match=titleCount==1 ? titled : 0;
  if (!match) return;
  if (!job->outcome.empty()) {
    if (job->expected==value(document) && job->expectedPID==std::to_string(pid) &&
        job->expectedWindow==std::to_string(match)) job->outcome=performControl(job,pid,window,document);
    return;
  }
  if (!job->direction.empty()) {
    if ((job->direction!="up" && job->direction!="down") || job->expected!=value(document) ||
        job->expectedPID!=std::to_string(pid) || job->expectedWindow!=std::to_string(match)) return;
    int budget=500;
    const auto deadline=std::chrono::steady_clock::now()+std::chrono::milliseconds(900);
    if (!revealEdge(window,job->direction=="up",CGRectZero,0,budget,deadline,window,document)) return;
  }
  job->pid=pid; job->window=match; job->document=value(document);
 }
}
static void browserResult(napi_env env,napi_status status,void* raw) {
  auto* job=static_cast<BrowserJob*>(raw);
  napi_value result;
  if (!job->outcome.empty()) {
    napi_create_string_utf8(env,status==napi_ok ? job->outcome.c_str() : "uncertain",NAPI_AUTO_LENGTH,&result);
  } else if (status==napi_ok && job->window) {
    napi_create_object(env,&result);
    setInteger(env,result,"pid",job->pid);
    setInteger(env,result,"windowId",job->window);
    setText(env,result,"document",job->document);
  } else napi_get_undefined(env,&result);
  napi_resolve_deferred(env,job->deferred,result);
  napi_delete_async_work(env,job->work);
  delete job;
}
static napi_value browserJob(napi_env env,napi_callback_info info,bool control) {
  size_t argc=1;
  napi_value args[1],promise,name;
  napi_get_cb_info(env,info,&argc,args,nullptr,nullptr);
  auto* job=new BrowserJob();
  if (control) job->outcome="changed";
  if(argc==1) {
    job->bundle=property(env,args[0],"bundle");
    job->direction=property(env,args[0],"reveal");
    job->expected=property(env,args[0],"document");
    job->expectedPID=property(env,args[0],"pid");
    job->expectedWindow=property(env,args[0],"windowId");
    if (control) {
      job->role=property(env,args[0],"role");
      job->label=property(env,args[0],"label");
      job->frame=property(env,args[0],"frame");
      job->input=property(env,args[0],"value");
    }
  }
  if(napi_create_promise(env,&job->deferred,&promise)!=napi_ok || napi_create_string_utf8(env,"ework.browser-target",NAPI_AUTO_LENGTH,&name)!=napi_ok
     || napi_create_async_work(env,nullptr,name,inspectBrowser,browserResult,job,&job->work)!=napi_ok || napi_queue_async_work(env,job->work)!=napi_ok) {
    if(job->work)napi_delete_async_work(env,job->work);
    delete job;
    napi_throw_error(env,nullptr,"无法核对浏览器窗口");
    return nullptr;
  }
  return promise;
}
static napi_value browserTarget(napi_env env,napi_callback_info info) { return browserJob(env,info,false); }
static napi_value performBrowserControl(napi_env env,napi_callback_info info) { return browserJob(env,info,true); }

struct InspectedApplication { std::string name,bundle,path; int pid=0; bool active=false; };
struct InspectJob {
  napi_async_work work=nullptr; napi_deferred deferred=nullptr;
  std::string bundle,path,code="application_identity_mismatch",reason;
  std::vector<InspectedApplication> apps;
};
static void executeInspect(napi_env,void* raw) {
 @autoreleasepool {
  auto* job=static_cast<InspectJob*>(raw);
  NSString* path=job->path.empty() ? nil : canonical([NSURL fileURLWithPath:string(job->path)]);
  NSBundle* app=path ? [NSBundle bundleWithPath:path] : nil;
  if(job->bundle.empty() || job->path.empty() || ![string(job->path) isAbsolutePath] || ![path.pathExtension isEqualToString:@"app"] || ![app.bundleIdentifier isEqualToString:string(job->bundle)]) {
    job->reason="准确 .app 路径与 bundle_id 不匹配，未运行任何应用。";return;
  }
  NSString* name=app.localizedInfoDictionary[@"CFBundleDisplayName"] ?: app.infoDictionary[@"CFBundleDisplayName"] ?: app.infoDictionary[@"CFBundleName"];
  if(![name isKindOfClass:NSString.class])name=path.lastPathComponent.stringByDeletingPathExtension;
  for(NSRunningApplication* running in NSWorkspace.sharedWorkspace.runningApplications)
    if([running.bundleIdentifier isEqualToString:string(job->bundle)] && [canonical(running.bundleURL) isEqualToString:path])
      job->apps.push_back({value(name),job->bundle,value(path),running.processIdentifier,running.active==YES});
  if(job->apps.empty())job->apps.push_back({value(name),job->bundle,value(path),0,false});
  job->code="application_identity_verified";
 }
}
static void completeInspect(napi_env env,napi_status status,void* raw) {
  auto* job=static_cast<InspectJob*>(raw);napi_value result,apps;napi_create_object(env,&result);napi_create_array(env,&apps);
  if(status==napi_ok) {
    uint32_t index=0;
    for(const auto& app:job->apps) {
      napi_value item,running,active;napi_create_object(env,&item);napi_get_boolean(env,app.pid>0,&running);napi_get_boolean(env,app.active,&active);
      setText(env,item,"name",app.name);setText(env,item,"bundle_id",app.bundle);setText(env,item,"launch_path",app.path);
      napi_set_named_property(env,item,"running",running);napi_set_named_property(env,item,"active",active);
      if(app.pid>0)setInteger(env,item,"pid",app.pid);napi_set_element(env,apps,index++,item);
    }
  }
  napi_set_named_property(env,result,"apps",apps);setText(env,result,"code",status==napi_ok ? job->code : "application_inspection_cancelled");setText(env,result,"reason",job->reason);
  napi_resolve_deferred(env,job->deferred,result);napi_delete_async_work(env,job->work);delete job;
}
static napi_value inspect(napi_env env,napi_callback_info info) {
  size_t argc=1;napi_value args[1];napi_get_cb_info(env,info,&argc,args,nullptr,nullptr);auto* job=new InspectJob();
  if(argc==1){job->bundle=property(env,args[0],"bundle_id");job->path=property(env,args[0],"launch_path");}
  napi_value promise,name;
  if(napi_create_promise(env,&job->deferred,&promise)!=napi_ok || napi_create_string_utf8(env,"ework.application-inspection",NAPI_AUTO_LENGTH,&name)!=napi_ok
      || napi_create_async_work(env,nullptr,name,executeInspect,completeInspect,job,&job->work)!=napi_ok || napi_queue_async_work(env,job->work)!=napi_ok) {
    if(job->work)napi_delete_async_work(env,job->work);delete job;napi_throw_error(env,nullptr,"无法创建只读应用解析任务。");return nullptr;
  }
  return promise;
}
static void completeLaunch(napi_env env,napi_status status,void* raw) {
  auto* job=static_cast<LaunchJob*>(raw);auto state=job->state;
  {std::lock_guard<std::mutex> guard(launchesMutex);launches.erase(job->id);}
  napi_value result,performed,dispatched;napi_create_object(env,&result);
  {std::lock_guard<std::mutex> guard(state->mutex);
    const bool success=status==napi_ok && state->code=="application_started";
    if(state->dispatched && !success)napi_get_null(env,&performed);else napi_get_boolean(env,success,&performed);
    napi_get_boolean(env,state->dispatched,&dispatched);
    napi_set_named_property(env,result,"performed",performed);napi_set_named_property(env,result,"dispatched",dispatched);
    if(state->code=="launch_focus_changed"){napi_value terminal;napi_get_boolean(env,true,&terminal);napi_set_named_property(env,result,"terminal",terminal);}
    setText(env,result,"code",state->code);setText(env,result,"effect",success ? "application_started" : state->dispatched ? "unknown" : "not_dispatched");
    setText(env,result,"delivery_mode","background");setText(env,result,"reason",state->reason);
    setText(env,result,"bundle_id",state->bundle);setText(env,result,"launch_path",state->path);
    if(state->pid>0)setInteger(env,result,"pid",state->pid);
    if(state->dispatched){setInteger(env,result,"foreground_before",state->foregroundBefore);if(state->finished)setInteger(env,result,"foreground_after",state->foregroundAfter);}
    if(state->candidates.count) {napi_value paths;napi_create_array_with_length(env,state->candidates.count,&paths);uint32_t index=0;for(NSString* path in state->candidates){napi_value text;napi_create_string_utf8(env,path.UTF8String,NAPI_AUTO_LENGTH,&text);napi_set_element(env,paths,index++,text);}napi_set_named_property(env,result,"candidates",paths);}
  }
  napi_resolve_deferred(env,job->deferred,result);napi_delete_async_work(env,job->work);delete job;
}
static napi_value launch(napi_env env,napi_callback_info info) {
  size_t argc=1;napi_value args[1];napi_get_cb_info(env,info,&argc,args,nullptr,nullptr);
  auto* job=new LaunchJob();
  if(argc==1) {job->id=property(env,args[0],"request_id");job->bundle=property(env,args[0],"bundle_id");job->path=property(env,args[0],"launch_path");}
  if(job->id.empty() || job->bundle.empty()) {delete job;napi_throw_error(env,nullptr,"缺少宿主启动身份");return nullptr;}
  {std::lock_guard<std::mutex> guard(launchesMutex);if(!launches.empty()){delete job;napi_throw_error(env,nullptr,"已有后台启动尚未完成");return nullptr;}launches[job->id]=job->state;}
  napi_value promise,name;
  if(napi_create_promise(env,&job->deferred,&promise)!=napi_ok || napi_create_string_utf8(env,"ework.background-launch",NAPI_AUTO_LENGTH,&name)!=napi_ok
      || napi_create_async_work(env,nullptr,name,executeLaunch,completeLaunch,job,&job->work)!=napi_ok || napi_queue_async_work(env,job->work)!=napi_ok) {
    {std::lock_guard<std::mutex> guard(launchesMutex);launches.erase(job->id);}
    if(job->work)napi_delete_async_work(env,job->work);delete job;napi_throw_error(env,nullptr,"无法创建有界后台启动任务，未投递启动。");return nullptr;
  }
  return promise;
}
static napi_value cancelLaunch(napi_env env,napi_callback_info info) {
  size_t argc=1;napi_value args[1];napi_get_cb_info(env,info,&argc,args,nullptr,nullptr);size_t size=0;
  if(argc==1 && napi_get_value_string_utf8(env,args[0],nullptr,0,&size)==napi_ok && size<=256) {
    std::string id(size+1,'\0');napi_get_value_string_utf8(env,args[0],id.data(),id.size(),&size);id.resize(size);
    std::shared_ptr<LaunchState> state;
    {std::lock_guard<std::mutex> guard(launchesMutex);auto found=launches.find(id);if(found!=launches.end())state=found->second.lock();}
    if(state){std::lock_guard<std::mutex> guard(state->mutex);state->cancelled=true;state->wake.notify_all();}
  }
  napi_value result;napi_get_undefined(env,&result);return result;
}
#include "command-game.hpp"
static napi_value init(napi_env env,napi_value exports) {
  napi_property_descriptor properties[]={
    {"gameInput",nullptr,GameInput::command,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"browserTarget",nullptr,browserTarget,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"performBrowserControl",nullptr,performBrowserControl,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"inspect",nullptr,inspect,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"launch",nullptr,launch,nullptr,nullptr,nullptr,napi_default,nullptr},
    {"cancelLaunch",nullptr,cancelLaunch,nullptr,nullptr,nullptr,napi_default,nullptr}};
  napi_define_properties(env,exports,sizeof(properties)/sizeof(properties[0]),properties);return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME,init)
