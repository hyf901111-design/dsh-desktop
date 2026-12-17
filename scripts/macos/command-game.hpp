#pragma once

// Opt-in, foreground-only game controls. Keystrokes never go to the global
// event stream. Window, application instance and document must stay fixed.
// Use a native release timer so a delayed JS callback cannot strand a key.
namespace GameInput {
struct Binding {
  NSRunningApplication *owner = nil;
  id window = nil;
  NSString *document = nil;
  bool browser = false;
  std::vector<CGKeyCode> down;
  uint64_t revision = 0;

  bool front() const {
    return owner && !owner.terminated && owner.active &&
      [NSWorkspace.sharedWorkspace.frontmostApplication isEqual:owner];
  }
  bool check(bool bind) {
    if (!front() || !AXIsProcessTrusted()) return false;
    auto flags = NSEvent.modifierFlags;
    if (flags & (NSEventModifierFlagCommand | NSEventModifierFlagControl | NSEventModifierFlagOption | NSEventModifierFlagShift)) return false;
    id app = CFBridgingRelease(AXUIElementCreateApplication(owner.processIdentifier));
    if (!app) return false;
    AXUIElementRef ax = (__bridge AXUIElementRef)app;
    AXUIElementSetMessagingTimeout(ax,.045);
    id win = readAX(ax,kAXFocusedWindowAttribute);
    if (!win || CFGetTypeID((__bridge CFTypeRef)win)!=AXUIElementGetTypeID() || (!bind && ![window isEqual:win])) return false;
    auto current = (__bridge AXUIElementRef)win;
    AXUIElementSetMessagingTimeout(current,.045);
    if (![readAX(current,kAXRoleAttribute) isEqual:@"AXWindow"] || [readAX(current,kAXModalAttribute) boolValue]) return false;
    id focus = readAX(ax,kAXFocusedUIElementAttribute);
    if (focus && CFGetTypeID((__bridge CFTypeRef)focus)!=AXUIElementGetTypeID()) return false;
    auto focused = (__bridge AXUIElementRef)focus;
    if (focused) AXUIElementSetMessagingTimeout(focused,.045);
    NSString *role = focused ? readAX(focused,kAXRoleAttribute) : nil;
    if (focus && (!role || ![@[@"AXWindow",@"AXGroup",@"AXWebArea",@"AXCanvas",@"AXImage",@"AXScrollArea",@"AXUnknown"] containsObject:role])) return false;
    if (browser) {
      NSString *url=readAX(current,kAXDocumentAttribute);
      if (![url isKindOfClass:NSString.class] || !([url hasPrefix:@"https://"] || [url hasPrefix:@"http://"]) ||
          (!bind && ![url isEqual:document]) || !([role isEqual:@"AXWebArea"] || [role isEqual:@"AXCanvas"])) return false;
      if (bind) document=[url copy];
    }
    if (bind) window=win;
    return front();
  }
  bool post(CGKeyCode key,bool press) {
    if (!owner || owner.terminated) return false;
    CGEventRef event=CGEventCreateKeyboardEvent(nullptr,key,press);
    if (!event) return false;
    CGEventSetFlags(event,0);
    CGEventPostToPid(owner.processIdentifier,event);
    CFRelease(event);
    return true;
  }
  void release() {
    ++revision;
    for (auto key:down) post(key,false);
    down.clear();
  }
  void close() {
    release();
    owner=nil;window=nil;document=nil;browser=false;
  }
  bool bind() {
    close();
    NSRunningApplication *app=NSWorkspace.sharedWorkspace.frontmostApplication;
    if (!app || app.processIdentifier==NSRunningApplication.currentApplication.processIdentifier ||
        app.activationPolicy!=NSApplicationActivationPolicyRegular || !app.bundleURL) return false;
    NSString *category=[[NSBundle bundleWithURL:app.bundleURL] objectForInfoDictionaryKey:@"LSApplicationCategoryType"];
    browser=app.bundleIdentifier && [@[@"com.google.Chrome",@"com.apple.Safari",@"org.mozilla.firefox",@"com.microsoft.edgemac",@"com.brave.Browser"] containsObject:app.bundleIdentifier];
    if (!browser && !([category isKindOfClass:NSString.class] && [category hasPrefix:@"public.app-category."] && [category hasSuffix:@"games"])) return false;
    owner=app;
    if (check(true)) return true;
    close();
    return false;
  }
  bool play(NSString *codes,int ms) {
    static const std::map<std::string,CGKeyCode> allowed={
      {"A",0},{"S",1},{"D",2},{"F",3},{"H",4},{"G",5},{"Z",6},{"X",7},{"C",8},{"V",9},{"B",11},{"Q",12},
      {"W",13},{"E",14},{"R",15},{"Y",16},{"T",17},{"O",31},{"U",32},{"I",34},{"P",35},{"L",37},{"J",38},
      {"K",40},{"N",45},{"M",46},{"Space",49},{"Left",123},{"Right",124},{"Down",125},{"Up",126}};
    NSArray<NSString*> *names = [codes componentsSeparatedByString:@","];
    if (names.count<1 || names.count>2 || ms<50 || ms>3000) return false;
    std::vector<CGKeyCode> keys;
    for (NSString *name in names) {
      auto it=allowed.find(name.UTF8String);
      if (it==allowed.end() || CGEventSourceKeyState(kCGEventSourceStateHIDSystemState,it->second)) return false;
      keys.push_back(it->second);
    }
    release();
    if (!check(false)) {close();return false;}
    for (auto key:keys) {
      if (!post(key,true)) {release();return false;}
      down.push_back(key);
    }
    const auto ticket=revision;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,ms*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
      if (revision==ticket) release();
    });
    return true;
  }
};
static Binding game;

static napi_value command(napi_env env,napi_callback_info info) {
  size_t count=1;
  napi_value arg,result;
  bool ok=false;
  if ([NSThread isMainThread] && napi_get_cb_info(env,info,&count,&arg,nullptr,nullptr)==napi_ok && count==1) {
    const auto op=property(env,arg,"op");
    if (op=="bind") ok=game.bind();
    else if (op=="close") {game.close();ok=true;}
    else if (op=="up") {game.release();ok=true;}
    else if (op=="current") {
      // Catch tab, window and text-field changes while holding a key.
      // With no pressed keys, play() verifies the target before each action.
      ok=game.down.empty() ? game.front() : game.check(false);
      if (!ok) game.close();
    } else if (op=="keys") {
      napi_value value;
      int32_t ms;
      if (napi_get_named_property(env,arg,"ms",&value)==napi_ok && napi_get_value_int32(env,value,&ms)==napi_ok)
        ok=game.play(string(property(env,arg,"codes")),ms);
    }
  }
  napi_get_boolean(env,ok,&result);
  return result;
}
}
