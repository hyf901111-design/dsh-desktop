#!/usr/bin/env node

// Builds a separate native test binary. Its fake authorization/audio hooks are
// compiled out of the production addon, so this never opens a permission prompt.
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, beforeEach, test } from 'node:test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'sherlock-voice-native-test-'))
const binary = path.join(temporaryDirectory, 'research-voice-test.node')
const build = spawnSync(process.execPath, [
  path.join(root, 'scripts/build-research-voice.mjs'), '--testing', '--output', binary
], { encoding: 'utf8' })
assert.equal(build.status, 0, `Native voice build failed:\n${build.stdout}\n${build.stderr}`)
const native = createRequire(import.meta.url)(binary)
test('a busy command snapshot preserves tap order without reusing buffers or accepting partial input', () => {
  for (let count=0; count<=4; count++) {
    const frames=Array.from({length:count+2},(_,i)=>i+1)
    assert.deepEqual(native.__testAudioHandoff(count,false),[count,0,0,320*frames.length,...frames])
    assert.deepEqual(native.__testAudioHandoff(count,true),[count,0,0,320,1])
  }
  for (const count of [5,6]) assert.deepEqual(native.__testAudioHandoff(count,false),[4,0,1,320,1])
})
test('command audio retains soft tails, counts real silence and never decodes a truncated suffix',()=>{
  const output = path.join(temporaryDirectory,'command-audio-test')
  execFileSync('/usr/bin/xcrun',['clang++','-std=c++17','-x','c++','-I',path.join(root,'scripts/macos'),'-','-o',output],
    {input:String.raw`
      #include "command-audio.hpp"
      #include <cassert>
      int main() {
        CommandAudio a;
        a.prepare(16000);
        auto feed = [&](float v,int blocks) {
          float wave[320];
          for(int i=0;i<320;i++) wave[i] = v*std::sin(i*.63);
          while(blocks--) a.append(wave,320);
        };
        feed(.0001,800);
        assert(!a.eligible());
        feed(.002,14);
        feed(.0001,10);
        assert(a.eligible() && a.quiet()==.2);
        auto clip=a.clip();
        assert(clip.size()==39*320 && clip[15*320+1]>.001);
        feed(.0015,6);
        assert(a.quiet()==0);
        feed(.0001,25);
        assert(a.eligible() && a.quiet()==.5);
        feed(.01,620);
        assert(a.eligible());
        feed(.01,900);
        assert(!a.eligible());
        a.reset();
        assert(!a.eligible() && a.quiet()==0);
        // Online captures start a new session, including its own room floor.
        a = CommandAudio{};
        a.prepare(16000);
        feed(.01,30);
        // Even a pause just beyond half a second may separate a
        // brief destination from its filter. Keep them on one upload.
        feed(0,27);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,2);
        auto mark=a.onlinePause();
        assert(mark && !a.onlineEnded());
        feed(0,23); // a short prefix can still introduce a second clause
        assert(a.onlinePause()==mark && !a.onlineEnded());
        feed(.01,22);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,38);
        assert(a.onlinePause() && a.onlinePause()!=mark && !a.onlineEnded());
        feed(0,10);
        assert(a.onlineEnded());
        const float next[]={.15f,-.15f};
        a.append(next,2);
        assert(!a.onlineEnded());
        // The first one-second phrase can be a question followed by
        // "don't click". Preserve the opening until any continuation.
        a=CommandAudio{};
        a.prepare(16000);
        feed(.06,53);
        feed(0,46);
        const auto opening=a.onlinePause();
        assert(opening && !a.onlineEnded());
        feed(.06,51);
        assert(!a.onlinePause());
        feed(0,38);
        assert(a.onlinePause()!=opening && !a.onlineEnded());
        feed(0,2);
        assert(a.onlineEnded());
        // A sustained phrase can finish the remote upload sooner. The
        // release gate still sees the same silence and any continuation.
        a=CommandAudio{};
        a.prepare(16000);
        feed(.06,110);
        feed(0,15);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,2);
        assert(a.onlinePause() && !a.onlineEnded());
        feed(0,21);
        assert(!a.onlineEnded());
        feed(.04,2);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,40);
        assert(a.onlineEnded());
        a=CommandAudio{};
        a.prepare(16000);
        // A longer phrase may finish uploading at 280 ms. A later
        // correction still invalidates that same marker before release.
        feed(.06,158);
        feed(0,13);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,2);
        assert(a.onlinePause() && !a.onlineEnded());
        feed(0,23);
        assert(!a.onlineEnded());
        feed(.05,5);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(0,40);
        assert(a.onlineEnded());
        a=CommandAudio{};
        a.prepare(16000);
        feed(.06,84);
        feed(0,24);
        assert(!a.onlinePause() && !a.onlineEnded());
        feed(.06,10);
        assert(!a.onlinePause());
        feed(0,26);
        assert(a.onlinePause() && !a.onlineEnded());
        feed(0,16);
        assert(!a.onlineEnded());
        feed(0,2);
        assert(a.onlineEnded());
        // A long gap between brief words is not sustained speech.
        a=CommandAudio{};
        a.prepare(16000);
        feed(.06,25);
        feed(0,48);
        feed(.06,39);
        feed(0,40);
        assert(!a.onlineEnded());
        feed(0,4);
        assert(a.onlineEnded());
      }
    `})
  execFileSync(output)
})
test('command endpoint and quiet tail do not depend on tap packetization or interleaving',()=>{
  const output = path.join(temporaryDirectory,'command-frame-test')
  execFileSync('/usr/bin/xcrun',['clang++','-std=c++17','-x','c++','-I',path.join(root,'scripts/macos'),'-','-o',output],
    {input:String.raw`
      #include "command-audio.hpp"
      int main() {
        for (const int rate : {16000,44100,48000}) {
          const size_t step = rate/50;
          std::vector<float> samples(119*step), stereo(2*samples.size(),.8f);
          for (size_t i=0; i<samples.size(); ++i) {
            const double t = double(i)/rate;
            const double level = i>=17*step && i<81*step ? .04 : .00012;
            samples[i] = stereo[i*2] = level*std::sin(t*3700) + .00065*std::sin(t*314.159);
          }
          CommandAudio reference;
          reference.prepare(rate);
          reference.append(samples.data(),samples.size());
          if (!reference.eligible() || reference.quiet() < .6) return 1;
          for (const size_t block : {127,320,512,1024,2048}) {
            CommandAudio a;
            a.prepare(rate);
            for (size_t i=0; i<samples.size(); i+=block)
              a.append(&stereo[2*i],std::min(block,samples.size()-i),2);
            if (a.first!=reference.first || a.last!=reference.last ||
                a.voiced!=reference.voiced || a.quiet()!=reference.quiet() ||
                a.clip()!=reference.clip()) return 2;
            a.append(samples.data(),step-1);
            if (a.quiet()!=reference.quiet() || a.takeLead()) return 3;
            a.reset();
            a.append(samples.data(),step);
            if (a.eligible() || a.quiet()!=0 || a.total!=step || a.last || a.takeLead()) return 4;
            size_t at=step;
            for (;at<19*step;) {
              const size_t count = std::min(block,19*step-at);
              a.append(&stereo[2*at],count,2);
              at+=count;
              if (a.takeLead()!=(at==19*step) || a.eligible()) return 8;
            }
            if (a.takeLead()) return 9;
            a.reset();
            a.append(&stereo[2*17*step],2*step,2);
            if (!a.takeLead() || a.takeLead() || a.eligible()) return 10;
          }
          // Sustained soft audio alone cannot initiate or authorize a
          // command. It can buy a short grace period after a word.
          CommandAudio tail;
          tail.prepare(rate);
          auto near = [&](double factor) {
            std::vector<float> part(step);
            for (size_t i=0;i<step;i++) part[i]=tail.floor*factor*std::sin(2*3.14159265*31*i/step);
            tail.append(part.data(),step);
          };
          for (int i=0;i<10;++i) near(2.52);
          if (tail.voiced || tail.last || tail.eligible() || tail.takeLead()) return 5;
          for (int i=0;i<7;++i) near(12);
          const size_t verified=tail.voiced, stop=tail.last;
          if (!tail.eligible()) return 6;
          for (int i=0;i<35;++i) near(2.52);
          if (tail.voiced!=verified || tail.last<=stop || tail.last>stop+12*step || tail.quiet()<.44) return 7;
        }
      }
    `})
  execFileSync(output)
})
let events = []
const flush = () => new Promise((resolve) => setTimeout(resolve, 15))

beforeEach(() => {
  native.dispose()
  events = []
  native.init((event) => events.push(event))
})
after(() => {
  native.dispose()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('online-only input has a separate channel and cancelling a permission request revokes it', async () => {
  const requestId = 'command-online-explicit'
  assert.throws(() => native.startOnline('command-cloud-usual'), /online request/)
  native.startOnline(requestId)
  native.cancel(requestId)
  native.__testAuthorize(requestId)
  await flush()
  assert.deepEqual(events, [
    { type:'state', requestId, state:'authorizing' },
    { type:'cancelled', requestId }
  ])
})

test('initialization does not authorize, and start remains independent of the Fn switch', async () => {
  await flush()
  assert.deepEqual(events, [])
  assert.throws(() => native.start('', 'zh-CN'), /requestId/)
  assert.throws(() => native.start('id', ''), /locale/)
  assert.throws(() => native.setEnabled('yes'), /boolean/)
  native.setEnabled(false)
  native.start('click', 'zh-CN')
  await flush()
  assert.deepEqual(events, [{ type: 'state', requestId: 'click', state: 'authorizing' }])
})

test('stop during permission authorization cancels once and ignores the eventual authorization result', async () => {
  native.start('permission', 'zh-CN')
  native.setEnabled(false)
  native.stop('permission')
  native.stop('permission')
  native.__testAuthorize('permission')
  await flush()
  assert.deepEqual(events, [
    { type: 'state', requestId: 'permission', state: 'authorizing' },
    { type: 'cancelled', requestId: 'permission' }
  ])
})

test('cancellation makes pending authorization and late recognition inert', async () => {
  native.setEnabled(true)
  native.start('old', 'zh-CN')
  native.cancel('old')
  native.__testAuthorize('old')
  native.__testResult('old', '不能创建组件', true, false)
  native.start('new', 'zh-CN')
  native.__testAuthorize('old')
  native.__testAuthorize('new')
  await flush()
  assert.deepEqual(events.map(({ type, requestId, state }) => ({ type, requestId, state })), [
    { type: 'state', requestId: 'old', state: 'authorizing' },
    { type: 'cancelled', requestId: 'old', state: undefined },
    { type: 'state', requestId: 'new', state: 'authorizing' },
    { type: 'state', requestId: 'new', state: 'listening' }
  ])
})

test('stop waits for recognition and finalizes exactly once', async () => {
  native.setEnabled(true)
  native.start('once', 'zh-CN')
  native.__testAuthorize('once')
  native.__testResult('once', '分析今天的市场', false, false)
  native.stop('once')
  native.stop('once')
  native.__testResult('once', '分析今天的市场走势。', true, false)
  native.__testResult('once', '迟到的识别', true, false)
  native.cancel('once')
  await flush()
  assert.deepEqual(events.filter((event) => event.type === 'final'), [
    { type: 'final', requestId: 'once', text: '分析今天的市场走势。' }
  ])
  assert.equal(events.filter((event) => event.state === 'transcribing').length, 1)
  assert.equal(events.filter((event) => event.type === 'cancelled').length, 0)
})

test('empty final and ten seconds without speech never create a final instruction', async () => {
  native.setEnabled(true)
  native.start('empty', 'zh-CN')
  native.__testAuthorize('empty')
  native.__testResult('empty', '  ', true, false)
  native.start('silent', 'zh-CN')
  native.__testAuthorize('silent')
  native.__testTick('silent', 10.1, 10.1, false, 0)
  await flush()
  assert.equal(events.some((event) => event.type === 'final'), false)
  assert.deepEqual(events.filter((event) => event.type === 'error').map(({ code }) => code), ['no_speech', 'no_speech'])
})

test('silence keeps recording until an explicit stop, then preserves the final transcript', async () => {
  native.setEnabled(true)
  native.start('silence', 'zh-CN')
  native.__testAuthorize('silence')
  native.__testResult('silence', '创建一个风险分析表', false, false)
  native.__testTick('silence', 4, 2.1, true, 0.2)
  await flush()
  assert.equal(events.some(event => event.state === 'transcribing'), false)
  native.stop('silence')
  native.__testTick('silence', 10, 8, true, 0)
  await flush()
  assert.equal(events.filter((event) => event.state === 'transcribing').length, 1)
  assert.deepEqual(events.filter((event) => event.type === 'final'), [
    { type: 'final', requestId: 'silence', text: '创建一个风险分析表' }
  ])
  assert(events.filter((event) => event.type === 'level').every(({ level }) => level >= 0 && level <= 1))
})

test('recording is bounded and only explicit cancellation aborts the active request', async () => {
  native.setEnabled(true)
  native.start('bounded', 'zh-CN')
  native.__testAuthorize('bounded')
  native.__testResult('bounded', '长指令', false, false)
  native.__testTick('bounded', 90.1, 0, true, 0.9)
  native.setEnabled(false)
  await flush()
  assert.equal(events.filter((event) => event.type === 'cancelled').length, 0)
  native.cancel('bounded')
  native.__testResult('bounded', '不应提交', true, false)
  await flush()
  assert.equal(events.filter((event) => event.state === 'transcribing').length, 1)
  assert.equal(events.filter((event) => event.type === 'cancelled').length, 1)
  assert.equal(events.filter((event) => event.type === 'final').length, 0)
})

test('temporarily disabling Fn while a permission prompt is open does not cancel recognition', async () => {
  native.setEnabled(true)
  native.start('prompt-blur', 'zh-CN')
  native.setEnabled(false)
  native.__testAuthorize('prompt-blur')
  native.__testResult('prompt-blur', '保留授权后创建的内容', true, false)
  await flush()
  assert.deepEqual(events, [
    { type: 'state', requestId: 'prompt-blur', state: 'authorizing' },
    { type: 'state', requestId: 'prompt-blur', state: 'listening' },
    { type: 'final', requestId: 'prompt-blur', text: '保留授权后创建的内容' }
  ])
})

test('Fn requires two completed isolated taps while the research window is active', async () => {
  native.setEnabled(true)
  const fn = (down, time, modifiers = false, active = true) => native.__testFn(down, modifiers, false, time, active)
  fn(true, 1); fn(false, 1.1); fn(true, 1.25); fn(false, 1.35)
  await flush()
  assert.equal(events.filter((event) => event.type === 'toggle').length, 1)
  events.length = 0
  fn(true, 2); native.__testFn(true, false, true, 2.05, true); fn(false, 2.1)
  fn(true, 2.2); fn(false, 2.3)
  fn(true, 3, true); fn(false, 3.1, true)
  fn(true, 4, false, false); fn(false, 4.1, false, false)
  fn(true, 4.2, false, false); fn(false, 4.3, false, false)
  await flush()
  assert.equal(events.filter((event) => event.type === 'toggle').length, 0)
})

test('releasing Fn before Shift clears the chord and allows the next isolated double tap', async () => {
  native.setEnabled(true)
  const fn = (down, modifiers, time) => native.__testFn(down, modifiers, false, time, true)
  fn(true, false, 1) // Fn down.
  fn(true, true, 1.05) // Shift down while Fn remains held.
  fn(false, true, 1.1) // Fn up while Shift remains held.
  // Shift up is not a Fn event and is ignored by the real local monitor.
  fn(true, false, 1.3); fn(false, false, 1.4)
  fn(true, false, 1.55); fn(false, false, 1.65)
  await flush()
  assert.deepEqual(events, [{ type: 'toggle' }])
})

test('a modifier event while Fn is held does not masquerade as a Fn release', async () => {
  native.setEnabled(true)
  const fn = (down, modifiers, time) => native.__testFn(down, modifiers, false, time, true)
  fn(true, false, 1)
  fn(true, true, 1.05) // Shift down: monitor forwards the existing fnDown state.
  // Releasing Shift produces no call while Fn is still held.
  fn(false, false, 1.1) // Release Fn: this chord must not count as a tap.
  fn(true, false, 1.2); fn(false, false, 1.3)
  await flush()
  assert.equal(events.length, 0)
  fn(true, false, 1.4); fn(false, false, 1.5)
  await flush()
  assert.deepEqual(events, [{ type: 'toggle' }])
})

test('native lifecycle does not keep a Node process alive', () => {
  const source = `const n = require(${JSON.stringify(binary)}); n.init(() => {}); n.setEnabled(true); n.dispose(); n.dispose()`
  execFileSync(process.execPath, ['-e', source], { timeout: 5000 })
})


test('one Fn tap ends an existing recording without waiting for a second tap', async () => {
  native.setEnabled(true)
  native.start('single-finish', 'zh-CN')
  native.__testAuthorize('single-finish')
  native.__testFn(true, false, false, 1, true)
  native.__testFn(false, false, false, 1.1, true)
  await flush()
  assert.equal(events.filter(event => event.type === 'finish').length, 1)
  assert.equal(events.filter(event => event.type === 'toggle').length, 0)
})


test('holding Fn activates once and releasing sends finish, while chords and disabled state do not activate', async () => {
  native.setEnabled(true)
  native.__testFn(true, false, false, 1, true)
  native.__testFn(true, false, false, 1.4, true)
  native.__testFn(true, false, false, 1.5, true)
  native.__testFn(false, false, false, 2, true)
  await flush()
  assert.deepEqual(events, [{ type: 'hold-start' }, { type: 'finish' }])
  events = []
  native.__testFn(true, false, false, 3, true)
  native.__testFn(true, true, true, 3.1, true)
  native.__testFn(true, false, false, 3.5, true)
  native.__testFn(false, false, false, 4, true)
  native.setEnabled(false)
  native.__testFn(true, false, false, 5, true)
  native.__testFn(true, false, false, 5.4, true)
  await flush()
  assert.deepEqual(events, [])
})

for (const failed of [false, true]) {
  test(`empty terminal recognition preserves the usable partial (failed=${failed})`, async () => {
    native.start('empty-terminal', 'zh-CN')
    native.__testAuthorize('empty-terminal')
    native.__testResult('empty-terminal', '生成三行测试表格', false, false)
    native.stop('empty-terminal')
    native.__testResult('empty-terminal', '  ', true, failed)
    native.__testResult('empty-terminal', '迟到回调', true, false)
    await flush()
    assert.deepEqual(events.filter(event => event.type === 'final'), [
      { type: 'final', requestId: 'empty-terminal', text: '生成三行测试表格' }
    ])
    assert.equal(events.some(event => event.type === 'error'), false)
  })
}

for (const mode of ['failed', 'early', 'empty', 'released']) {
  test('command requires a complete recognition after release: ' + mode, async () => {
    const id = 'command-' + mode
    native.start(id, 'zh-CN')
    native.__testAuthorize(id)
    native.__testResult(id, '点击', false, false)
    if (mode !== 'early') native.stop(id)
    native.__testResult(id, mode === 'empty' ? '' : '点击搜索按钮', true, mode === 'failed')
    native.__testResult(id, '旧结果', true, false)
    await flush()
    assert.deepEqual(events.filter(event => event.type === 'final').map(event => event.text),
      mode === 'released' ? ['点击搜索按钮'] : [])
    assert.equal(events.some(event => event.type === 'error'), mode !== 'released')
  })
}

test('command pauses tolerate a steady fan only after speech, never a varying signal', async () => {
  const id = 'command-background'
  native.start(id, 'zh-CN')
  native.__testAuthorize(id)
  native.__testResult(id, '点击发送后关闭豆包', false, false)
  for (let i = 0; i < 30; i++) native.__testTick(id, 2+i/30, i/30, true, .012)
  native.__testTick(id, 3, 0, true, .12)
  for (let i = 1; i < 30; i++) native.__testTick(id, 3+i/30, i/30, true, i%2 ? .012 : .024)
  for (let i = 0; i < 14; i++) native.__testTick(id, 4+i/30, i/30, true, .012)
  await flush()
  assert.equal(events.some(e => e.state === 'transcribing'), false)
  native.__testTick(id, 4.55, .55, true, .012)
  await flush()
  assert.equal(events.filter(e => e.state === 'transcribing').length, 1)
  assert.equal(events.some(e => e.type === 'utterance'), false)
  native.__testResult(id, '点击发送后，关闭豆包', true, false)
  await flush()
  assert.deepEqual(events.filter(e => e.type === 'utterance').map(e => e.text), ['点击发送后，关闭豆包'])
  native.cancel(id)
})

test('command endpointing waits for quiet and stable text, then accepts exactly one final', async () => {
  const id = 'command-pause'
  native.start(id, 'zh-CN')
  native.__testAuthorize(id)
  native.__testTick(id, 2, 1, true, 0)
  native.__testResult(id, '打开', false, false)
  native.__testTick(id, 3, .65, true, 0)
  native.__testTick(id, 3.4, .9, true, .1)
  native.__testResult(id, '打开网页搜索', false, false)
  await flush()
  assert.equal(events.some(e => e.state === 'transcribing' || e.type === 'final'), false)
  native.__testTick(id, 5, .9, true, 0)
  await flush()
  assert.equal(events.filter(e => e.state === 'transcribing').length, 1)
  assert.equal(events.some(e => e.type === 'final'), false)
  native.__testResult(id, '打开网页搜索天气', true, false)
  native.__testTick(id, 11, 11, false, 0)
  native.__testTick(id, 46, 46, false, 0)
  native.__testResult(id, '继续输入上海', false, false)
  native.__testTick(id, 3, .39, true, 0)
  await flush()
  assert.equal(events.filter(e => e.state === 'transcribing').length, 1)
  native.__testTick(id, 3.2, .51, true, 0)
  await flush()
  assert.equal(events.filter(e => e.state === 'transcribing').length, 2)
  assert.equal(events.filter(e => e.type === 'utterance').length, 1)
  native.__testResult(id, '继续输入上海', true, false)
  await flush()
  assert.deepEqual(events.filter(e => e.type === 'utterance').map(e => e.text), ['打开网页搜索天气','继续输入上海'])
  assert.equal(events.at(-1).state,'listening')
  assert.equal(events.some(e => e.type === 'final' || e.type === 'error'),false)
  native.cancel(id)
})

test('a failed automatic segment cannot send a partial and leaves the next segment live', async () => {
  const id = 'command-recover'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  native.__testResult(id,'点击发送',false,false)
  native.__testTick(id,2,1,true,0)
  native.__testResult(id,'',true,false)
  native.__testResult(id,'搜索南京',false,false)
  native.__testTick(id,2,1,true,0)
  native.__testResult(id,'搜索南京',true,false)
  await flush()
  assert.equal(events.filter(e=>e.type==='input-incomplete').length,1)
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),['搜索南京'])
  assert.equal(events.at(-1).state,'listening')
  for (let i=0;i<2;i++) {
    native.__testResult(id,'打开菜单',false,false)
    native.__testTick(id,2,1,true,0)
    native.__testResult(id,'打开菜单',false,true)
  }
  await flush()
  assert.equal(events.filter(e=>e.type==='utterance').length,1)
  assert.equal(events.at(-1).type,'error')
})

test('only a missing microphone callback warns, and recovery drops the old partial', async () => {
  const id = 'command-stall'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  native.__testTick(id, 3, 3, false, 0)
  native.__testResult(id, '点击发送', false, false)
  native.__testTick(id, 4, 1, true, -1)
  native.__testTick(id, 5.1, 2.1, true, -1)
  native.__testTick(id, 6, 3, true, -1)
  native.__testResult(id, '点击发送', true, false)
  native.__testTick(id, 6.1, 3.1, false, 0)
  native.__testTick(id, 7, 4, false, 0)
  await flush()
  assert.deepEqual(events.filter(e=>e.type.startsWith('input-')).map(e=>e.type),['input-stalled','input-restored'])
  assert.equal(events.some(e=>e.type==='error'||e.type==='utterance'||e.state==='transcribing'),false)
  native.__testResult(id,'搜索杭州',false,false)
  native.__testTick(id, 2, 1, true, 0)
  native.__testResult(id,'搜索杭州',true,false)
  await flush()
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),['搜索杭州'])
  native.cancel(id)
})

test('speech conditioning preserves the raw meter, silence, strong signals and stereo input',()=>{
  for (const rate of [44100,48000]) {
    assert.deepEqual(native.__testSpeechBuffer(rate,0,1),[0,0,0])
    for (const [rms,channels] of [[.1,1],[.009,1],[.004,2]]) {
      assert.deepEqual(native.__testSpeechBuffer(rate,rms,channels),Array(3).fill(Math.fround(rms)))
    }
    const [raw,attack,steady]=native.__testSpeechBuffer(rate,.004,1)
    assert.equal(raw,Math.fround(.004))
    assert.ok(steady>raw && attack>steady && attack<.025)
  }
})

test('soft syllables hold the phrase across empty meter ticks', async () => {
  const id = 'command-tail'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  native.__testResult(id,'搜索北京',false,false)
  native.__testTick(id,2,.52,true,.007)
  native.__testTick(id,2.06,.58,true,0)
  await flush()
  assert.equal(events.some(e=>e.state==='transcribing'),false)
  native.__testTick(id,2.5,1.02,true,0)
  await flush()
  assert.equal(events.at(-1).state,'transcribing')
  native.cancel(id)
})

test('an ordinal or unfinished verb can continue across a short pause', async () => {
  const id = 'command-ordinal'
  native.start(id, 'zh-CN')
  native.__testAuthorize(id)
  for (const [i,words] of ['在搜索框','在搜索框里','点开','点开第','点开第二'].entries()) {
    native.__testResult(id, words, false, false)
    native.__testTick(id, 2+i, .64, true, 0)
  }
  await flush()
  assert.equal(events.some(e=>e.state==='transcribing'),false)
  native.__testResult(id, '点开第二条结果', false, false)
  native.__testTick(id, 7, .52, true, 0)
  native.__testResult(id, '点开第二条结果', true, false)
  await flush()
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text), ['点开第二条结果'])
  native.cancel(id)
})

test('only a hosted command emits bounded mono 16k frames, never silence or an overlong suffix', async () => {
  const phrase = '打开研究看板'
  for (const [id,rate,seconds,audible,expected] of [
    ['command-local',48000,1,true,false], ['command-cloud-silent',44100,1,false,false],
    ['command-cloud-detailed',48000,18,true,true], ['command-cloud-long',48000,31,true,false], ['command-cloud-44',44100,1,true,true],
    ['command-cloud-16',16000,1,true,true], ['command-cloud-48',48000,1,true,true]
  ]) {
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    const samples = Float32Array.from({length:rate*seconds}, (_,i) => audible ? .2*Math.sin(i*2*Math.PI*880/rate) : 0)
    native.__testCommandAudio(rate,Buffer.from(samples.buffer))
    native.__testResult(id,phrase,false,false)
    native.__testTick(id,2,.55,true,0)
    native.__testResult(id,phrase,true,false)
    await flush()
    const segment = events.find(e=>e.requestId===id && e.type==='utterance')
    assert.ok(segment,id)
    const frames = events.filter(e=>e.requestId===id && (e.type==='command-frame' || e.type==='command-end'))
    assert.equal(frames.length>0,expected,id)
    if (expected) {
      const pcm = Buffer.concat(frames.map(e=>e.commandPcm ?? Buffer.alloc(0)))
      assert.equal(frames.at(-1).type,'command-end')
      assert.ok(Math.abs(pcm.length-32000*seconds)<200)
      assert.ok(pcm.readInt16LE(3000)!==0 || pcm.readInt16LE(3002)!==0)
    }
    assert.equal(events.some(e=>!['command-frame','command-end'].includes(e.type) && e.commandPcm),false)
    native.cancel(id)
  }
})

test('blocks attributed commands with a speaker, time and optional recipient',()=>{
  for(const text of ['他当时说把插件中心给打开我是在附属你给我保持现在这样',
    '她昨天还跟我讲，点技能','他们那时候又对我说打开定时任务','打开知识库，我只是在复述']){
    assert.equal(native.__testConflict(text,text),true,text)
  }
  assert.equal(native.__testConflict('把插件中心给打开','把插件中心给打开'),false)
})

test('holds both labels of a spoken change of mind as a native veto until local review', async()=>{
  const tone = Buffer.from(Float32Array.from({length:9600},(_,i)=>.17*Math.sin(i*.31)).buffer)
  for (const [i, phrase] of [
    '不要选已暂停，选已开启标签', '先别点技能我要点的是应用', '点文件资料不对改点经验记忆标签',
    '不是插件请点技能这个选项', '点文件资料不对改点经验记忆标签算了',
    '不是技能，我想要的是应用那个分类', '不是已暂停我要的是已完成标签', '不是插件我要的是技能分类算了',
    '别弄应用了，现在马上换去技能这个分类', '先不要点经验记忆了还是切回文件资料页签',
    '不弄文件资料，现在立刻选经验记忆那个标签', '先不弄技能，选应用分类', '不弄文件资料',
    '把任务状态切到已暂停，等等我说反了，应该选已开启', '分类先选 MCP，说错了，我要的是应用',
    '先别管这些经验记忆，现在调出文件资料', '别管那些文件资料',
  ].entries()) {
    const id = 'command-cloud-revision-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    native.__testCommandAudio(16000,tone)
    native.__testResult(id,phrase,false,false)
    native.__testCommandAudio(16000,Buffer.alloc(16*800*4))
    native.__testTick(id,1.5,.8,true,0)
    await flush()
    const held = events.filter(e=>e.requestId===id && e.type==='command-reset')
    assert.equal(held.length,1,phrase)
    assert.equal(held[0].witness,phrase)
    assert.ok(!events.some(e=>e.requestId===id && e.type==='command-end'),phrase)
    native.__testResult(id,phrase,true,false)
    await flush()
    native.cancel(id)
  }
})

test('sends one payload-free command lead for adjacent voiced frames without changing stream eligibility',async()=>{
  for (const id of ['command-cloud-adjacent','command-local-adjacent']) {
    const frame=(ms,voiced=true)=>native.__testCommandAudio(16000,voiced?
      Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.023*Math.sin(i*.27)).buffer):
      Buffer.alloc(16*ms*4))
    let elapsed=0
    const tick=async(ms,voiced=true)=>{
      frame(ms,voiced)
      elapsed+=ms
      native.__testTick(id,elapsed/1000,voiced?0:ms/1000,true,voiced ? .023 : 0)
      await flush()
    }
    const notices=type=>events.filter(e=>e.requestId===id&&e.type===type)
    const cloud=id.startsWith('command-cloud-')?1:0
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try {
      await tick(20)
      await tick(180,false)
      await tick(39)
      assert.equal(notices('command-lead').length,0)
      await tick(1)
      await tick(20)
      assert.equal(notices('command-lead').length,cloud)
      if (cloud) assert.deepEqual(notices('command-lead')[0],{type:'command-lead',requestId:id})
      assert.equal(notices('command-frame').length,0)
      await tick(40)
      assert.equal(notices('command-frame').length,cloud)
      await tick(130)
      assert.equal(notices('command-lead').length,cloud)
      native.__testResult(id,'打开笔记',false,false)
      await tick(860,false)
      native.__testResult(id,'打开笔记',true,false)
      await flush()
      assert.equal(notices('utterance').length,1)
      elapsed=0
      await tick(40)
      assert.equal(notices('command-lead').length,2*cloud)
    } finally { native.cancel(id) }
  }
})

test('marks sustained native voice only after enough sound, never from quiet or elapsed time',async()=>{
  const id='command-cloud-sustained'
  const frame=ms=>native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.012*Math.sin(i*.16)).buffer))
  const silence=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  try {
    frame(140)
    native.__testResult(id,'说',false,false)
    native.__testTick(id,.14,0,true,.016)
    silence(220)
    native.__testTick(id,.36,.22,true,0)
    await flush()
    const frames=()=>events.filter(e=>e.requestId===id&&e.type==='command-frame')
    assert.ok(frames().length>=1)
    assert.ok(frames().every(e=>e.sustainedSpeech===undefined))
    frame(220)
    native.__testTick(id,.58,0,true,.016)
    await flush()
    assert.equal(frames().at(-1)?.sustainedSpeech,true)
    silence(180)
    native.__testTick(id,.76,.18,true,0)
    await flush()
    assert.equal(frames().at(-1)?.sustainedSpeech,undefined)
  }finally{native.cancel(id)}
})

test('marks uninterrupted measured quiet only after the last sound and changes the mark on resumption',async()=>{
  const id='command-cloud-quiet-anchor'
  const tone = ms => native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.16*Math.sin(i*.35)).buffer))
  const silence = ms => native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  try {
    tone(700)
    native.__testResult(id,'点击已完成标签',false,false)
    native.__testTick(id,.70,0,true,.18)
    silence(120)
    native.__testTick(id,.82,.12,true,0)
    await flush()
    const frames = () => events.filter(e=>e.requestId===id && e.type==='command-frame')
    assert.equal(frames().length,2)
    assert.ok(frames().every(frame=>frame.quietAfterSample===undefined))
    silence(120)
    native.__testTick(id,.94,.24,true,0)
    await flush()
    const anchor=frames().at(-1)?.quietAfterSample
    assert.ok(Number.isSafeInteger(anchor) && anchor>0)
    tone(260)
    native.__testTick(id,1.20,0,true,.18)
    await flush()
    assert.equal(frames().at(-1)?.quietAfterSample,undefined)
    native.__testResult(id,'点击已完成标签再看类型',false,false)
    silence(240)
    native.__testTick(id,1.44,.24,true,0)
    await flush()
    const next=frames().at(-1)?.quietAfterSample
    assert.ok(next>anchor)
    assert.equal(events.some(e=>e.requestId===id && e.type==='command-end'),false)
    silence(800)
    native.__testTick(id,2.24,1.04,true,0)
    await flush()
    const ended=events.filter(e=>e.requestId===id && e.type==='command-end')
    assert.equal(ended.length,1)
    assert.equal(ended[0].quietAfterSample,next)
  } finally {native.cancel(id)}
})

test('delivers consecutive audio during speech and resets at a negation without flushing it', async()=>{
  const id='command-cloud-stream'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  for(let i=0;i<10;i++) {
    native.__testCommandAudio(48000,frame)
    native.__testTick(id,.1*(i+1),0,true,.2)
  }
  await flush()
  const chunks=events.filter(e=>e.type==='command-frame')
  assert.ok(chunks.length>=9)
  assert.equal(events.some(e=>e.type==='utterance' || e.type==='command-end'),false)
  native.__testCommandAudio(48000,frame.subarray(0,frame.length/2))
  native.__testResult(id,'打开笔记',false,false)
  native.__testTick(id,1.7,.55,true,0)
  native.__testResult(id,'打开笔记',true,false)
  await flush()
  const pcm=Buffer.concat(events.filter(e=>e.commandPcm).map(e=>e.commandPcm))
  assert.ok(Math.abs(pcm.length-33600)<100,events.map(e=>e.commandPcm?.length).join(","))
  assert.equal(events.filter(e=>e.type==='command-end').length,1)
  assert.ok(events.findIndex(e=>e.type==='command-end') < events.findIndex(e=>e.type==='utterance'))
  native.__testCommandAudio(48000,frame)
  native.__testResult(id,'不要打开表格',false,false)
  native.__testTick(id,3,.55,true,0)
  native.__testResult(id,'不要打开表格',true,false)
  await flush()
  assert.equal(events.filter(e=>e.type==='command-end').length,1)
  assert.equal(events.filter(e=>e.type==='command-reset').length,1)
  native.cancel(id)
})

test('keeps audio for polite requests but vetoes a revised question or negation', async()=>{
  const id='command-cloud-courtesy'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  let time = 0
  for (const phrase of ['能不能帮我切到表格？','打开表格了吗？','你能帮我打开笔记吗？','能不能帮我不要打开设置？',
    '把资料库打开，行吗 ？','先 别 打开知识库，行吗 ？',
    '在帮我检查第三页的文字和图形有没有重叠吗？','在帮我把第三页的图片挪到右边吗？',
    '帮我看一下，这张表格是不是有重复行？','帮我检查这一页，是不是要删除内容？',
    '再帮我检查第七页的正文是否超出了页面？','先别帮我检查这一页是否符合模板',
    '请统计这批材料还有多少，重复项不要算进去','请统计这批材料还有多少，不要算了',
    '帮我算库存相差多少？余量不许冲抵','帮我算库存多少，不许上传',
    '请帮我查查这几行相差多少钱 ？','帮我查查，是不是不要操作了？',
    '新建一份演示介绍为什么会下雨','为什么新建一份演示','给第三页写一句备注讲怎么做','先别写备注解释为什么',
    '能帮我看一眼第三行用的什么格式？','我说帮我看一眼第三行用的什么格式？',
    '帮我给演示内容讲清楚怎么申请','不要给演示描述怎么前往机场',
    '请把这页的小标题改成，到底是谁在敲门？','这页的小标题改成红色吗？',
    '这张幻灯片你帮我核对两个标题字号一样吗？','这页你帮我看完标题再打开设置吗？',
    '把封面的标题写成，今天去哪儿？','先别把标题写成，今天去哪儿？',
    '你帮我查一下这个图表标题用的什么字号？','你帮我查一下标题然后别动？',
    '哪个批次用时最少，具体是多少？','哪个组销量最高，发给我？',
    '你查一下第七页小标题是不是粗体？','你看一下第七页是不是要打开设置？',
    '帮我给当前页加讲者备注，提醒我演示的时候带样机。','帮我给当前页加讲者备注，提醒我交班的时候先别操作。',
    '给第四页写一句演讲备注，轮到北站的时候，记得提示换乘。','给第二页补一条演讲备注，演练的时候，记得提醒我，算了。',
    '哪道环节的评分最低，具体是多少？','哪条线最高，帮我发给同事？',
    '麻烦找一下，哪家店回收最多，一共多少件？','帮我找找哪条线最高，发给我？',
    '第四页的两个栏目标题，现在分别叫什么？','第四页的两个栏目标题都不要动，叫什么？',
    '把封免主标题改成冬日集市，副标题不要改。','把封面主标题改成冬日集市，主标题不要改。',
    '请将封面副标题换成班组例会主标题不要动','把封面副标题换成班组例会，主标题不要动，算了',
    '想请教一下，第四页白色标题比黄色的那行差多少磅？','请问第四页修改成多少磅？',
    '我想问一下，左边的正文分几栏？','我想问，第四页几行，帮我发给他？']) {
    for (let i=0;i<5;i++) {
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,phrase,false,false)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,phrase,true,false)
    await flush()
  }
  assert.deepEqual(events.map(e=>e.type).filter(t=>['command-end','command-reset'].includes(t)),
    Array(28).fill(['command-end','command-reset']).flat())
  const objections = events.filter(e=>e.type==='command-reset')
  assert.ok(objections.some(e=>e.witness==='打开表格了吗？' && typeof e.peer==='string'))
  assert.equal(objections.some(e=>e.commandPcm),false)
  assert.equal(events.some(e=>e.type!=='command-reset' && (e.witness || e.reviewTail)),false)
  native.cancel(id)
})

test('admits an interrupted property list only with a matching complete read of the previous edit',()=>{
  const subject='刚才改名的那张卡现在叫啥'
  const witness=subject+'宽度多少啊'
  for(const part of ['宽','宽度','宽度多']){
    assert.equal(native.__testConflict(subject+'？'+part,witness),false)
  }
  for(const invalid of [witness+'改到三百',witness+'算了',witness.replace('宽度','高度'),'打开右侧文件页签']) {
    assert.equal(native.__testConflict(subject+'？宽度多',invalid),true,invalid)
  }
})

test('a result check attached to a scoped control is distinct from retracting it',()=>{
  const query='定时任务列表里已暂停和以完成的各有多少'
  const completeRead=query.replace('以完成','已完成')+'别改见面哦。'
  for(const part of ['别改','别改界']){
    assert.equal(native.__testConflict(query+part,completeRead),false,part)
    for(const other of ['打开管理用量',completeRead+'算了',completeRead.replace('暂停','开启'),query+'别改标题',query+'别改了撤回'])
      assert.equal(native.__testConflict(query+part,other),true,other)
  }
  const requested='上次设的那个宽度撤回，其他编辑保持不变。'
  const alternative=requested.replace('设的','说的')
  assert.equal(native.__testConflict(alternative,requested),false)
  for(const mismatch of [alternative,requested.replace('宽','高'),requested+'等一下',requested.replace('撤回','还原'),requested.replace('其他编辑保持不变','')])
    assert.equal(native.__testConflict(alternative,mismatch),true,mismatch)
  assert.equal(native.__testConflict('奥德赛，我刚才改的那高度撤回，别的','奥德赛我刚才改的那高度撤回别的不动。'),false)
  assert.equal(native.__testConflict('奥德赛，我刚才改的那宽度撤回，别的','奥德赛我刚才改的那高度撤回别的不动。'),true)
  for(const text of [
    '现在右边选中啥？还有开的所有叶','现在右边选中啥还有开的所有叶签都给我说下',
    '哎，这夜的周额度啥时候重置来着？','再过多久本周配额会刷新？',
    '排序改成文件名声序，其他条件别动哈。','请把排序换成按更新时间降序，其他的筛选条件不要动',
    '刚刚明那张看看他的宽高对不对哈。','上次编辑的那个组件，确认一下高度是多少？','这里总共几项，停用的有哪些？',
    '确认下刚才绘画排序调整的对不对还有左边来有没有打开','刚刚文件筛选调整得对不对？','把筛选状态改为暂停，确认当前结果对不对？','清空列表筛选，看看是不是一共有十条？','帮我把左下卡片宽调到320，核对下尺寸对不对。','把左侧面板收起，确认收起来了没？','左侧会话切回最近使用，确认没问题吧？','右侧平线在选中的是哪个叶签？','左边会话改成工作区分组，设置对不？','左上售后原因是选中状态吗？','撤销刚才的右上更名，看看标题回去没','右下总计的高度是250像素没错吧？','刚才那两条里哪个暂停了？','前面三个里面有几个是全局的？','名字里带早报的有几条？','刚才的资料总共几份呀？','回访卡的宽高是260和180没错吧？','奥德赛，我刚才改的那高度撤回，别的不动','把上次调过的宽度还原，其他都保留','刚才设置的宽度撤销掉，其他的修改保留','刚才设的高度撤销掉，别的编辑留着','调左下宽340高180，右下宽260，看下有没有重叠']){
    assert.equal(native.__testConflict(text,text),false,text)
    for(const tail of ['不对，先停','，不对','等等','算了','不要执行','别动','要不要继续','取消，先停一下'])
      assert.equal(native.__testConflict(text+tail,text),true,text+tail)
  }
  for(const words of ['参照第一张的宽度把右下改成同宽，高度不要改','让左上跟右下一样高，宽度别动',
    '刚刚改名的那张卡现在叫什么？高度是多少？','当前查找出来的有几项，叫什么？','启用和没有启用的各有哪些？']) {
    assert.equal(native.__testConflict(words,words),false,words)
    for(const other of ['同事说'+words,'如果'+words,words+'等一下不操作',words+'，取消，先停一下',words+'算了'])
      assert.equal(native.__testConflict(other,words),true,other)
  }
  assert.equal(native.__testConflict('切到知识库，不对，确认一下','切到知识库'),true)
  for (const head of ['点全部', '先选一下已暂停', '麻烦帮我选择经验记忆标签', '选 MCP'])
    for (const turn of ['说错', '说错了，选已开启', '说错错了', '口误，改点文件资料'])
      assert.equal(native.__testConflict(head + '，' + turn, head), true, head + turn)
  assert.equal(native.__testConflict('在搜索框输入口误记录','在搜索框输入口误记录'),false)
  for(const head of ['应用那个','文件资料','请把类别改成技能','嘿助手已开启这个','MCP'])
    for(const ending of ['说错了','口误，现在把分类改为插件'])
      assert.equal(native.__testConflict(head+ending,head),true,head+ending)
  for (const head of ['任务状态我刚说已开启', '分类选应用', '页签我刚才说的是文件资料', '帮我把类别改成技能'])
    for (const turn of ['说错','口误，改点文件资料','哎，说错了，选全部'])
      assert.equal(native.__testConflict(head + '，' + turn, head), true, head + turn)
  assert.equal(native.__testConflict('搜索我刚说的文件','搜索我刚说的文件'),false)
})

test('a self-correction of a switching verb is an objection even when the first intent was complete', () => {
  for (const start of ['先切到文件资料','请切换到已完成标签','帮我点应用','麻烦换到插件这一栏','状态帮我选已开启','我想看经验记忆','我要看应用']) {
    for (const change of ['刚才那个说错了','我说反了','说错了，切到已暂停那一栏','口误，改点技能']) {
      assert.equal(native.__testConflict(start + '，' + change, start), true, start + change)
    }
    assert.equal(native.__testConflict(start,start), false, start)
  }
  for (const word of ['在搜索框里输入说反了','在输入框填写刚才那个说错了'])
    assert.equal(native.__testConflict(word,word), false, word)
})

test('a final spoken objection outranks a complete filter and preserves explicit dictation',()=>{
  for(const lead of ['选择已暂停这个标签','先点应用分类','把状态切到已开启','点一下 MCP 这一栏']){
    assert.equal(native.__testConflict(lead+'取消',lead),true,lead)
    assert.equal(native.__testConflict(lead+'，取消。',lead),true,lead)
  }
  for(const words of ['在搜索框里输入取消','在备注里键入先点应用分类取消','取消筛选'])
    assert.equal(native.__testConflict(words,words),false,words)
  for(const lead of ['把任务状态筛成已暂停','请点一下已开启','把表格打开']){
    for (const tail of ['别执行','别操作','不过别执行','但是别操作了','千万别执行啊','还是别做了','先别动手',
      '取消，保持原样','取消这个操作，先维持现状','取消了，保留原状吧'])
      assert.equal(native.__testConflict(lead+'，'+tail,lead),true,lead+tail)
  }
  for(const words of ['在搜索框里输入别执行','在输入框填写不过别操作','帮我输入“别执行”','在输入框里键入取消保持原样'])
    assert.equal(native.__testConflict(words,words),false,words)
})

test('a named speaker in either transcript keeps a quoted client request inert',()=>{
  for(const lead of ['嗯，刚才小陈说','前面林经理跟我说','那个同事建议','方才老宋又问']){
    assert.equal(native.__testConflict(lead+'切到右边文件','切到右边文件'),true, lead)
  }
})

test('keeps first-person examples off the control path even when speech drops the introduction',()=>{
  for(const intro of ['我只是在读这句话','嗯，我只是念一下这句','我现在举个例子','我是在读个例子']){
    assert.equal(native.__testConflict(intro+'，打开知识库','打开知识库'),true,intro)
  }
  for(const text of ['请在输入框里输入我现在举个例子','在输入框里填写我只是在读这句话'])
    assert.equal(native.__testConflict(text,text),false,text)
})

test('keeps a scoped tab restriction only for a corroborated literal prefix',()=>{
  const head='换右侧的知识库叶签，别打开整个知'
  const full='换右侧的知识库页签，别打开整个知识库应用。'
  assert.equal(native.__testConflict(head,full),false)
  for(const other of [full+'算了',full.replace('整个知识库','整个文件'),full.replace('右侧','左侧'),full+'然后打开工作',head]){
    assert.equal(native.__testConflict(head,other),true)
  }
  assert.equal(native.__testConflict(head+'，算了',full),true)
})

test('admits client state questions without treating a new action or cancellation as an inspection', async()=>{
  let id
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  // The simulated wall clock cannot advance the PCM silence counter.
  const pause=Buffer.alloc(48*950*Float32Array.BYTES_PER_ELEMENT)
  let time = 0
  const phrases = [
    '右侧屏现在显示哪个页签？','右侧屏现在显示哪个页签，点击一下？',
    '现在右侧评选中的是哪个叶千呀？','右侧评选中哪个叶千？算了',
    '目前右侧平显示的是哪个？','目前右侧平显示的是哪个？先点开',
    '左侧的会话列表是怎么排的？','左侧的会话列表是怎么排的，要不要改成最近？',
    '任务列表一共还有几条？','任务列表有几条，先别操作？',
    '定时任务各有多少项，别改界面啊','任务有几条，别改界面，算了',
    '别切页，报一下插件分类的数量有多少？','别切页，给我把插件都卸载了，要不要？',
    '右边现在开的是哪个叶？','右侧现在显示哪张？先别动',
    '左右两边是展开还是收着？','你说要不要把左右两边都收起来？',
    '插件里面哪些是启用的？','如果把插件全删了，还剩几个？',
    '别动现在的列表，读下结果里的名字？','先别动现在的列表，读下结果，然后打开文件？',
    '目前是浅色还是深色主题？','如果是深色主题，要不要改成浅色？',
    '筛选条件是啥类型？别动当前的筛选','帮我看看条目名称，别动设置，等等',
    '右边打开的是哪一个？底部还开着吗？','右边打开设置？底部展开一下？',
    '别动原来的筛选条件，帮我看看状态和类型','先别动任务列表，帮我看看，还得打开它',
    '把搜索框清空，其他条件别动','搜索框清空，先别动',
    '把搜索条件清掉，当前这个叶千别动哈。','把搜索条件清掉，当前这个文件别动哈。',
    '把搜索条件清掉，当前这个页签别动哈。','把搜索条件清掉，当前这个页签别动哈，取消了',
    '清空任务类型条件','刚才说打开任务界面，那事儿咱不操作',
    '请展开左边栏','请展开左边栏，算我反悔了',
    '切换到浅色模式','本来想切换到浅色模式，现在取消了',
    '手动上传的文件有几份？别改动筛选条件','把文件都上传给他，算了有几份？',
    '右上角的卡片叫什么，宽度是多少？','整理一下卡片然后看看宽度是多少？',
    '现在的任务哪些完成了？只看看不操作哈','打开这条任务，算了不操作',
    '问下左边和底部面板是开着还是收着，别动它们','把两个面板收起来，再等等别动它们',
    '把之前搜过的关键词去掉，当前分类别动','把文件删掉，当前分类别动',
    '麻烦切到MCP分类行不？','麻烦切到MCP分类行不？暂时先别切',
    '最靠前的两份文件叫啥？筛选先别乱动','把这两份文件移走，先别乱动',
    '现在左边蓝收好了不，还有底部面板打开了没？','现在右边蓝收好了不，直接删了文件吧',
    '左边会话换成按目录分组，别的都别动','左边会话换成按目录分组，先别动',
    '看看刚才改的有没有生效，核对下左侧和右侧选的叶签对不对','刚才改的生效了没，算了别切了',
    '在右边打开的那些叶签里指下文件叶签在哪我自己找别点','别人说在右边打开的那些页签里指下文件页签在哪，别点',
    '现在这两项插件的状态分别是什么？','这两项的状态分别是什么，别改，等等算了',
    '已暂停和已完成的各多少条，别动页面','暂停和已完成的各几条，不对，先别动',
    '看板先别动，选中的卡片叫什么？','看板别动，顺便整理，还是先别动',
    '不用改啊，给我说下结果数量和排序方向','先别改，把文件发给他再说',
    '选中那张卡片宽度设为四百像素，其他别动','选中卡片宽度调成200像素，先别动',
    '请撤回刚才给卡片改标题的那次操作','帮我撤回刚才给卡片改标题的操作，算了',
    '帮我看看左边栏和底部面板的开关状态，我不想换页面','帮我把面板打开，我不想换页面',
    '不用打开任务，告诉我第一条的名称和状态','不用打开任务，停掉第一条任务',
    '读一下筛出来的技能的名字和开关状态，别改','把开关打开，别改',
    '看看同事分享的那个研究看板是能编辑还是锁住的呀','同事说把看板解锁，怎么能编辑',
    '把看板上的卡片名字都念一遍我核对下改名对不对','给这张卡改名，不对先别改',
    '就留表格和演示文稿这两种文件就行，别的不用管','把这些文件都上传，别的不用管',
    '切到右侧文件叶签，别打开整个文件应用','切到右侧文件叶签，别打开文件了',
    '换右边的知识库页签，别打开整个知识库模式哈','换右边的知识库页签，别打开了',
    '把刚才改的那个卡片高度给撤掉','把刚才改的那个卡片高度给撤掉，先别动了',
    '按体积排序最小的先放前面','按体积排序，算了先放一放',
    '列表中哪些任务已经做完，报名字，别动页面','列表中有哪些任务，别动，算了']
  for (const [index, phrase] of phrases.entries()) {
    // Keep the simulated offset within the idle rotation window.
    if (index % 24 === 0) {
      if (id) native.cancel(id)
      time = 0
      id = `command-cloud-interface-${index}`
      native.start(id,'zh-CN')
      native.__testAuthorize(id)
    }
    for (let i=0;i<5;i++) {
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,phrase,false,false)
    native.__testCommandAudio(48000,pause)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,phrase,true,false)
    await flush()
    const eventsForVoice = events.filter(e=>['command-end','command-reset'].includes(e.type))
    assert.equal(eventsForVoice.length, index+1, phrase)
    assert.equal(eventsForVoice[index].type, index%2 ? 'command-reset' : 'command-end', phrase)
  }
  native.cancel(id)
})

test('holds an undo through a mid-sentence pause, honoring a delayed withdrawal', async()=>{
  const audio=ms=>native.__testCommandAudio(16000,Buffer.from(Float32Array.from(
    {length:ms*16},(_,i)=>.18*Math.sin(.27*i)).buffer))
  const silence=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*Float32Array.BYTES_PER_ELEMENT))
  const phrase='把刚才改的那个卡片高度给撤掉'
  for(const withdraw of [true,false]){
    const id='command-cloud-undo-pause-'+withdraw
    const ends=()=>events.filter(e=>e.requestId===id &&
      ['command-end','command-reset','utterance','error'].includes(e.type)).map(e=>e.type)
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      audio(2180)
      native.__testResult(id,phrase,false,false)
      silence(530)
      native.__testTick(id,2.71,.53,true,0)
      await flush()
      assert.deepEqual(ends(),[])
      if(withdraw){
        audio(860)
        native.__testResult(id,phrase+'，先别动了',false,false)
        silence(900)
        native.__testTick(id,4.47,.90,true,0)
      }else{
        silence(200)
        native.__testTick(id,2.91,.73,true,0)
      }
      await flush()
      assert.deepEqual(ends(),[withdraw?'command-reset':'command-end'])
    }finally{native.cancel(id)}
  }
})

test('prevents a withdrawn partial from resurfacing as a different imperative on local fallback', async()=>{
  const id='command-cloud-retracted'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  let time=0
  for (const [partial,final] of [['先别把左边展开','把左边展开'],['打开右边，等等，撤回','麻烦把右边打开'],['我说，切换到聊天','先切换到聊天']]) {
    for(let i=0;i<6;i++) {
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,partial,false,false)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,final,true,false)
    await flush()
  }
  assert.equal(events.filter(e=>e.type==='command-reset').length,3)
  assert.equal(events.filter(e=>e.type==='input-incomplete').length,3)
  assert.equal(events.some(e=>e.reviewText!==undefined),false)
  assert.equal(events.some(e=>e.type==='utterance'),false)
  native.cancel(id)
})

test('resolves a truncated calculation qualifier only into a complete read-only question', async()=>{
  const id='command-cloud-query-condition'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  let time=0
  const prefix='帮我算一下相差多少，重复的不许计'
  const complete=prefix+'入'
  for(const text of [complete,'打开表格',prefix+'入，算了先别动']){
    for(let i=0;i<6;i++){
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,prefix,false,false)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,text,true,false)
    await flush()
  }
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),[complete])
  assert.equal(events.filter(e=>e.type==='input-incomplete').length,2)
  native.cancel(id)
})

test('keeps interrupted field comparisons and data preservation clauses inspection-only',async()=>{
  const id='command-cloud-workbook-condition'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  const total='这几家仓库运费合计有多少元？先别'
  const rank='刚才算的净利润最低的组叫什么？剩下'
  let time=0
  for(const [partial,final] of [[rank+'元',rank+'几元？'],[total,total+'改里面的数。'],[rank,'打开主页'],[total,total+'改了']]){
    for(let i=0;i<6;i++){
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,partial,false,false)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,final,true,false)
    await flush()
  }
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),[rank+'几元？',total+'改里面的数。'])
  assert.equal(events.filter(e=>e.type==='input-incomplete').length,2)
  native.cancel(id)
})

test('ends a conversational cloud turn on sampled silence even after a late transcript rewrite', async()=>{
  const id='command-cloud-sample-clock'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const tone=Float32Array.from({length:12000},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000))
  const silence=ms=>native.__testCommandAudio(48000,Buffer.alloc(48*ms*4))
  const endings=['麻烦调出资料库','进入应用之后再','我要新开一个空白的','今天出发还挺早的','点开排第二的']
  for (const [i,words] of endings.entries()) {
    native.__testCommandAudio(48000,Buffer.from(tone.buffer))
    native.__testResult(id,words.slice(0,-1),false,false)
    silence(400)
    native.__testTick(id,1,.4,true,0)
    native.__testResult(id,words,false,false)
    await flush()
    assert.equal(events.filter(e=>e.type==='command-end').length,i)
    silence(60)
    native.__testTick(id,1.06,.46,true,0)
    await flush()
    assert.equal(events.filter(e=>e.type==='command-end').length,i===0 ? 1 : i)
    if (i) {
      const extra=i===1 || i===4 ? 450 : 170
      silence(extra)
      native.__testTick(id,1.06+extra/1000,.46+extra/1000,true,0)
      await flush()
      assert.equal(events.filter(e=>e.type==='command-end').length,i+1)
    }
    native.__testResult(id,words,true,false)
  }
  await flush()
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),endings)
  native.cancel(id)
})

test('separates a withdrawn clause from the next instruction but waits for a missing object after punctuation', async()=>{
  const id='command-cloud-clause'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const tone=Float32Array.from({length:12000},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000))
  const silence=ms=>native.__testCommandAudio(48000,Buffer.alloc(48*ms*4))
  for (const [phrase,hold] of [['打开页面，算了，',false],['修改这张卡片，别加别的',false],['把这个分类的',true],['打开，',true],['先收起右边栏然后，',true],['请切到演示，',false]]) {
    const count=()=>events.filter(e=>e.type==='command-end'||e.type==='command-reset').length
    const before=count()
    native.__testCommandAudio(48000,Buffer.from(tone.buffer))
    native.__testResult(id,phrase,false,false)
    silence(580)
    native.__testTick(id,1,.58,true,0)
    await flush()
    assert.equal(count(),before+(hold?0:1),phrase)
    if(hold) {
      silence(340)
      native.__testTick(id,1.34,.92,true,0)
      await flush()
    }
    assert.equal(count(),before+1)
    assert.equal(events.filter(e=>e.type==='command-end'||e.type==='command-reset').at(-1).type,
      /算了|别加别的/u.test(phrase)?'command-reset':'command-end')
    native.__testResult(id,phrase,true,false)
    await flush()
  }
  native.cancel(id)
})

test('ends a complete read question despite lagging words without splitting a pending object',async()=>{
  for (const [partial,final,expected] of [
    ['帮我核对一下，第六列是多少，符合刚才的','帮我核对一下，第六列是多少，符合刚才的要求吗？',1],
    ['帮我核对一下，第六列是多少，再改成原来的','帮我核对一下，第六列是多少，再改成原来的格式',0],
    ['我鼠标指着的这个按钮是用来干嘛的','我鼠标指着的这个按钮是用来干嘛的啊',1],
    ['上次你圈起来的那个开关是干什么的','上次你圈起来的那个开关是干什么的呀',1],
    ['帮我打开刚才圈起来的','帮我打开刚才圈起来的那一项',0],
    ['请打开上次看的','请打开上次看的那份笔记',0]
  ]){
    const id='command-cloud-question-'+partial.length
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    const old=events.filter(e=>e.type==='command-end').length
    native.__testCommandAudio(48000,Buffer.from(Float32Array.from({length:16800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer))
    native.__testResult(id,partial,false,false)
    native.__testCommandAudio(48000,Buffer.alloc(48*590*4))
    native.__testTick(id,1,.59,true,0)
    await flush()
    assert.equal(events.filter(e=>e.type==='command-end').length-old,expected,partial)
    native.__testResult(id,final,true,false)
    native.cancel(id)
    await flush()
  }
})

test('separates rapid pane commands on a sampled pause without splitting unfinished speech', async()=>{
  const id='command-cloud-navigation'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const tone=Float32Array.from({length:9600},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000))
  const silence=ms=>native.__testCommandAudio(48000,Buffer.alloc(48*ms*4))
  const phrases=['折叠底部面板','打开会话搜索','关闭会话搜索','展开底部面板','回到工作首页']
  const partials=['折叠底部面板面','打开会话搜索','关闭会话搜索','展开底部面','回到工作首页']
  for(const [i,words] of phrases.entries()) {
    native.__testCommandAudio(48000,Buffer.from(tone.buffer))
    native.__testResult(id,words.slice(0,2),false,false)
    silence(280)
    native.__testTick(id,1,.28,true,0)
    native.__testResult(id,partials[i],false,false)
    // A timer tick without new samples must not manufacture silence.
    native.__testTick(id,1.05,.33,true,0)
    await flush()
    assert.equal(events.filter(e=>e.type==='command-end').length,i)
    silence(100)
    native.__testTick(id,1.1,.38,true,0)
    await flush()
    assert.equal(events.filter(e=>e.type==='command-end').length,i+1)
    assert.equal(events.filter(e=>e.type==='utterance').length,i)
    native.__testResult(id,words,true,false)
  }
  await flush()
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),phrases)
  native.cancel(id)
})

test('an Odyssey command can pause before the pane name, and a dropped negation blocks it', async () => {
  const id = 'command-odyssey'
  native.start(id, 'zh-CN')
  native.__testAuthorize(id)
  for (const [i,words] of ['在奥德赛里','在奥德赛里打开研究看板然后','在奥德赛里打开研究看板然后展开'].entries()) {
    native.__testResult(id, words, false, false)
    native.__testTick(id, 2+i, .62, true, 0)
  }
  await flush()
  assert.equal(events.some(e=>e.state==='transcribing'),false)
  const phrase = '在奥德赛里打开研究看板然后展开底部面板'
  native.__testResult(id, phrase, false, false)
  native.__testTick(id, 6, .55, true, 0)
  native.__testResult(id, phrase, true, false)
  await flush()
  native.__testResult(id, '别收起底部面板', false, false)
  native.__testTick(id, 8, .55, true, 0)
  native.__testResult(id, '收起底部面板', true, false)
  await flush()
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text), [phrase])
  assert.ok(events.some(e=>e.type==='input-incomplete'))
  native.cancel(id)
})

test('a silent terminal request can recover without submitting or looping on errors', async () => {
  const id = 'command-idle'
  native.start(id, 'zh-CN')
  native.__testAuthorize(id)
  native.__testResult(id, '', true, false)
  native.__testResult(id, '打开网页', false, false)
  native.__testTick(id, 2, 1, true, 0)
  native.__testResult(id, '打开网页', true, false)
  native.__testResult(id, '', false, true)
  await flush()
  assert.deepEqual(events.filter(e => e.type === 'utterance').map(e => e.text), ['打开网页'])
  assert.equal(events.some(e => e.type === 'error'), false)
  native.__testResult(id, '', false, true)
  await flush()
  assert.equal(events.at(-1).type, 'error')
})

test('preserves a withheld instruction even after the other stream has a complete client request',()=>{
  for(const tail of ['我暂时不打算下达指令','我就不发操作指令了哈','现在不发出任何语音命令']){
    assert.equal(native.__testConflict('切换到笔记。'+tail,'切换到笔记'),true,tail)
    assert.equal(native.__testConflict('打开浏览器。'+tail,'打开浏览器'),true,tail)
  }
})
test('retains bounded state questions and the control result but drops reversals in either stream',()=>{
  for(const text of [
    '那 MCP 里面快捷报表是不是开着的？','左边侧边拦和右边平现在都是展开的对吧？',
    '体积多大？','排序改改，大文件排前头，别的限制别动。','小的文件放后面其他条件别动',
    '把刚才那搜索词清了，别碰原来的格式来源',
    '在这儿用语音控制都能干些什么？','筛出来那三项各自什么状态？','刚才搜到的那个开没开，启用了没？','排最后的那份叫什么？',
    '右下那张卡标题改成值班安排，别的都别动啊。','请把选中的卡片名字换成“本周特写”，其余组件都别碰。',
    '刚刚修改完的那张现在多大？会不会挡住旁边？','那三张宽和高分别是多少？','几个分类分别多少项，别切叶啊？',
    '两侧面板现在都收起来了吗？','这些组件尺寸会不会有遮挡？','核对一下刚调整的两张卡片状态对不对，有没有问题',
    '把状态改成已开启，看看是不是只有一项。','确认插件里面两项是开的对吧？'
  ]){
    assert.equal(native.__testConflict(text,text),false,text)
    assert.equal(native.__testConflict(text+'，不对，先停一下',text),true,text)
    assert.equal(native.__testConflict('刚才他说'+text,text),true,text)
  }
})

test('uses a longer same-question observation only for a matching truncated live prefix',()=>{
  const question='现在左上卡叫什么右下那张高度对不对'
  const start='现在左上卡叫什么？右下那张'
  assert.equal(native.__testConflict(start,question),false)
  for(const altered of [question.replace('左上','左下'),question+'马上关掉',question+'别动',question.replace('高度对不对','改成问好'), '刚才他说'+question])
    assert.equal(native.__testConflict(start,altered),true,altered)
  for(const draft of [start+'算了',start+'别动',start+'其实我说的不是这个'])
    assert.equal(native.__testConflict(draft,question),true,draft)
})

test('keeps UI guidance audio and courtesy questions distinct from commands withdrawn at the end',()=>{
  for(const words of ['我鼠标底下这个现在选的啥呀，还有哪些可以选？','我指针指着这里能选什么？','现在只剩多少条了分别叫什么？','这几条里多少个已经做完了？','还有哦 ，现在这些任务里组建任务的名字是啥占几成你说下。','现在这些任务里，组件任务的名字是啥，占几成，你说下。','我鼠标正指着的这个是什么用的啊，先别点','你刚才圈起来的这个怎么用，别替我点','把右侧调到工作页签行不？','教我怎么用这个下拉框，别帮我点啊','我想自己来，哪个按钮管左侧栏？','帮我圈一下管理用量的入口，别点进去','哎，停一下，教我怎么选任务类型，我自己来','能说过滤条件的那个搜索框在哪儿']) {
    assert.equal(native.__testConflict(words,words),false,words)
    for(const prefix of ['朋友说','不用了算了','我没让你'])assert.equal(native.__testConflict(prefix+words,words),true,prefix+words)
  }
  for(const words of ['指针指着这里能选什么，算了不要了？','他们说鼠标底下这个选了啥？','现在几条已经做完了，删除它们？','鼠标指着的那个按钮先不要动','刚才圈出来的那个咋用，算了','帮我打开左侧栏算了','右侧的按钮在哪里，不要标','帮我指下那个开关，别动了','别打开面板行不？','如果把底部面板收起行不？','哎，先停一下，教我怎么选任务类型，算了','停一下，接着打开浏览器','同事说过，过滤条件的那个搜索框在哪儿'])assert.equal(native.__testConflict(words,words),true,words)
})

test('keeps scoped canvas observations and preserve clauses for verification against the actual board',()=>{
 const trailingGuard='请撤回刚才加宽那一步，标题和下面那一排的高度都'
 assert.equal(native.__testConflict(trailingGuard,trailingGuard+'保留啊'),false)
 for(const second of [trailingGuard+'不要了',trailingGuard+'保留啊，算了',trailingGuard.replace('加宽','增宽')+'保留啊','请撤回刚才加宽那一步','打开插件'])
   assert.equal(native.__testConflict(trailingGuard,second),true,second)
 for(const body of ['这里面启用和没启用的哪个多呀差几项','目前技能分类里没有启用的有哪些，就看看不要碰按钮','现在应用里还没启用的有几个名字是啥就看别动开关','把下方那两张卡片高度统一到270像素，宽度维持原样哈','刚换过标题的那张宽度增加35像素高度别变啊','就撤回刚才加高度那步，标题和右边那列的宽度都保留哈','把左上角那张卡片名称设为每日计划宽高就不动了啊','核实一下这六张的标题和各自尺寸，先不改了','把左边的三张加高24个像素，横向不用动啊','把选中这个名字换成停车须知就行，其余的都别动','看看下边那排高度是不是相同','看看它和上方那个收入概览的宽度哪个更宽，差多少像素？','把上面两张的高度调成跟右下那张一样，宽度保持不变','撤回最后一次加宽，之前的改名要保留','刚刚加高的还是撤回吧','上一步变窄的操作请还原','当前这些任务里的组件任务名字是啥占几成你说下','这里有几个插件你说一下吧']){
   assert.equal(native.__testConflict(body,body),false,body)
   for(const end of ['，我没让你执行','，算了别动了','，不对，先停一下']){
      assert.equal(native.__testConflict(body+end,body),true,body+end)
   }
   assert.equal(native.__testConflict('有人说'+body,body),true,body)
 }
})

test('keeps a bounded threshold question with punctuation only for the completed calculation',async()=>{
  const id='command-cloud-measurement'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  const frame=Buffer.from(Float32Array.from({length:4800},(_,i)=>.2*Math.sin(i*2*Math.PI*880/48000)).buffer)
  let time=0
  const full='目前工时超过三十的部门差旅费合计是多少？'
  for(const final of [full,full+'先别查了','打开设备设置','把预算改成二十','告诉我密码是多少？']){
    for(let i=0;i<6;i++){
      native.__testCommandAudio(48000,frame)
      native.__testTick(id,time+=.1,0,true,.2)
    }
    native.__testResult(id,full,false,false)
    native.__testTick(id,time+=1,.95,true,0)
    native.__testResult(id,final,true,false)
    await flush()
  }
  assert.deepEqual(events.filter(e=>e.type==='utterance').map(e=>e.text),[full])
  assert.equal(events.filter(e=>e.type==='input-incomplete').length,4)
  assert.equal(events.filter(e=>e.type==='command-end').length,5)
  native.cancel(id)
})

test('keeps a clipped list value or an initial rejected option across a hesitant pause',async()=>{
  for(const [i,[first,full,negative]] of [
    ['麻烦帮我任务状态悬疑完','麻烦帮我任务状态选已完成，然后任务类型选全部类型',false],
    ['把任务类型换成组件任','把任务类型换成组件任务然后把状态换成已开启',false],
    ['状态设为已暂','状态设为已暂停，再搜日报',false],
    ['帮我先任务状态选已完成','帮我先任务状态选已完成，再任务类型选组件任务',false],
    ['麻烦先把类型换成全局任务','麻烦先把类型换成全局任务，然后选已暂停',false],
    ['帮我向任务状态','帮我先任务状态选已开启，再把类型选全部类型',false],
    ['帮我先，任务状态悬已开启。','帮我先，任务状态选已开启，接着找日报',false],
    ['先点一下技能标签','先点一下技能标签，再搜排班',false],
    ['请选插','请选插件，刚才那个说错了，切到技能标签页',true],
    ['点应','点应用，我说反了，点插件',true],
    ['帮我点经验记忆','帮我点经验记忆，不对，选中文件资料那一栏',true],
    ['请点插件','请点插件，我说反了，点一下技能这个页签',true],
    ['选一下已暂停','选一下已暂停，算了别执行',true],
    ['点一下已开启这个','点一下已开启这个页签，我说错了，别执行',true],
    ['点技能那个标','点技能那个标签，接着搜索清单',false],
    ['帮我选文件资料这一','帮我选文件资料这一栏，不对，不选了',true],
    ['点 M C','点 MCP 那一栏',false],
    ['我要看到 MCP 分类','我要看到 MCP 分类，直接点开它',false],
    ['我想看已完成的任务','我想看已完成的任务，算了',true],
    ['首先去知识库','首先去知识库，切到经验记忆',false],
    ['我要看到电子表格','我要看到电子表格，直接打开它',false],
    ['我想看研究看板那个页面','我想看研究看板那个页面，帮我打开一下',false],
    ['我想看看插件中心','我想看看插件中心，算了先别动',true],
    ['我想要看到笔','我想要看到笔记，但是不去了',true],
    ['我想看到定时任','我想看到定时任务，可是我暂时不切了',true],
    ['我要看到表格','我要看到表格，不过先不打开了吧',true],
    ['我想看看研究看','我想看看研究看板，直接打开它',false],
    ['把任务状态删成','把任务状态筛成全部，再在列表里搜目录',false],
    ['先把状态改成全','先把状态改成全部，再任务类型选组件任务',false],
    ['状态那一栏','状态那一栏，给我看已开启的',false],
    ['类型这栏','类型这栏，给我看全局任务',false],
    ['把分类里头','把分类里头的插件给我点开',false],
    ['换个关键词','换个关键词，搜一下工作周报',false],
    ['改一下搜索词','改一下搜索词，算了先不要改',true],
    ['把任务状态先调整到全','把任务状态先调整到全部，再把类型调整到组件任务',false],
    ['任务类型调整成全局任','任务类型调整成全局任务，等下先别操作',true],
    ['先把类型设置为组','先把类型设置为组件任务，状态切换成已完成',false],
    ['把状态切换成已开','把状态切换成已开启，再确认一下',false],
    ['把状态改成已完','把状态改成已完成，搜框里的字一起清空',false],
    ['请把类型选组件任','请把类型选组件任务，再切到已暂停',false],
    ['麻烦把任务状态筛成已暂','麻烦把任务状态筛成已暂停，不过别执行',true],
    ['请把任务类型直接设为全','请把任务类型直接设为全局任务',false],
    ['替我任务状态悬疑','替我任务状态选已暂停，类型改成全局任务',false],
    ['麻烦把状态','麻烦把状态改成已开启，不过先别改了',true],
    ['给我把右侧边栏','给我把右侧边栏展开来，再帮我隐藏一下左侧栏',false],
    ['把左边栏收','把左边栏收起来，再帮我把右侧边栏展开来',false],
    ['请你把左边栏','请你把左边栏打开一下然后收起右边栏',false],
    ['先把左侧边栏','先把左侧边栏显示然后把右侧边栏显示',false],
    ['把状态筛成全','把状态筛成全部，搜索排班',false],
    ['离开现在这个页面','离开现在这个页面，直接去工作首页',false],
    ['先离开定时任务','先离开定时任务，马上去聊天',false],
    ['麻烦你从知识库页面','麻烦你从知识库页面回到工作首页',false],
    ['从当前页','从当前页切换到笔记',false],
    ['把当前卡片的宽度改成310','把当前卡片的宽度改成310，高度改成215',false],
    ['左上那张卡片高度调到二百像素','左上那张卡片高度调到二百像素，宽度调到三百像素',false],
    ['把当前卡片的高度设成两百像','把当前卡片的高度设成两百像素，别做了',true],
    ['请把右下那张组件的宽调整到350个像','请把右下那张组件的宽调整到350个像素，然后高度调到230',false],
    ['左上那张卡片的宽度改为310项','左上那张卡片的宽度改为310像素，不过先别改了',true],
    ['改一下表头','改一下表头，把访问量改成总访问量',false],
    ['先把任务状态改成已暂停','先把任务状态改成已暂停，算了不要改',true],
    ['别弄应用了','别弄应用了，现在马上换去技能这个分类',true],
    ['不弄经验记忆','不弄经验记忆，直接选文件资料页签',true],
    ['我看一下桥北的库存','我看一下桥北的库存，改成六十五',false],
    ['我正在看西区的销量','我正在看西区的销量，先别动',true],
    ['已完成那个不选了','已完成那个不选了，直接把状态筛选设为已开启',true],
    ['应用这个不点了','应用这个不点了，还是把分类换成技能吧',true],
    ['先别点插','先别点插件我要点的是MCP',true],
    ['不要选经验记忆，','不要选经验记忆，请选文件资料',true],
    ['别点文件资料资','别点文件资料了，还是选经验记忆',true],
    ['先不要选经验记忆记','先不要选经验记忆，还是选中文件资料',true],
  ].entries()) {
    const id='command-cloud-hesitation-'+i
    const say=ms=>native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16*ms},(_,j)=>.17*Math.sin(j*.32)).buffer))
    const pause=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    say(1040)
    native.__testResult(id,first,false,false)
    pause(600)
    native.__testTick(id,1.64,.60,true,0)
    await flush()
    const ends=()=>events.filter(e=>e.requestId===id && ['command-end','command-reset','utterance'].includes(e.type))
    assert.equal(ends().length,0,first)
    say(880)
    native.__testResult(id,full,false,false)
    pause(800)
    native.__testTick(id,3.32,.80,true,0)
    await flush()
    assert.deepEqual(ends().map(e=>e.type),[negative?'command-reset':'command-end'],full)
    if(negative)assert.equal(ends()[0].witness,full)
    native.cancel(id)
  }
})

test('holds an interrupted choice if the first syllable changes or a correction is still waiting for its object',async()=>{
  const speak=ms=>native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16*ms},(_,j)=>.17*Math.sin(j*.33)).buffer))
  const pause=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for (const [i,[first,revised,full]] of [
    ['选经验记忆','嗯经验记忆','选经验记忆说错了点文件资料'],
    ['帮我点应用','帮我电应用','帮我点应用算了别点'],
    ['切到文件资料标签','切到文件资料标签不对','切到文件资料标签不对选经验记忆'],
    ['选技能','选技能说错了','选技能说错了改点插件'],
  ].entries()) {
    const id='command-cloud-revisionhold-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    speak(1260)
    native.__testResult(id,first,false,false)
    pause(260)
    native.__testResult(id,revised,false,false)
    pause(320)
    native.__testTick(id,1.84,.58,true,0)
    await flush()
    const verdict=()=>events.filter(e=>e.requestId===id&&['command-end','command-reset','utterance'].includes(e.type))
    assert.deepEqual(verdict(),[],revised)
    speak(1040)
    native.__testResult(id,full,false,false)
    pause(740)
    native.__testTick(id,3.62,.74,true,0)
    await flush()
    assert.deepEqual(verdict().map(e=>e.type),['command-reset'],full)
    assert.equal(verdict()[0].witness,full)
    native.cancel(id)
  }
})

test('bounds a leading first-step pause by audio time and still finishes a standalone instruction', async () => {
  const id='command-cloud-first-step'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16000},(_,i)=>.17*Math.sin(i*.23)).buffer))
  native.__testResult(id,'请先把状态换成已完成',false,false)
  native.__testCommandAudio(16000,Buffer.alloc(16*600*4))
  native.__testTick(id,1.6,.6,true,0)
  native.__testTick(id,1.7,.70,true,0)
  await flush()
  const ends=()=>events.filter(e=>e.requestId===id && ['command-end','command-reset','utterance'].includes(e.type))
  assert.equal(ends().length,0)
  native.__testCommandAudio(16000,Buffer.alloc(16*160*4))
  native.__testTick(id,1.76,.76,true,0)
  await flush()
  assert.deepEqual(ends().map(e=>e.type),['command-end'])
  native.cancel(id)
})

test('ends a bare option promptly once its hesitation allowance runs out', async () => {
  const id='command-cloud-bare-option'
  native.start(id,'zh-CN')
  native.__testAuthorize(id)
  native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16000},(_,i)=>.17*Math.sin(i*.23)).buffer))
  native.__testResult(id,'请点技能',false,false)
  native.__testCommandAudio(16000,Buffer.alloc(16*720*4))
  native.__testTick(id,1.72,.72,true,0)
  await flush()
  assert.equal(events.filter(e=>e.requestId===id && e.type==='command-end').length,1)
  assert.equal(events.filter(e=>e.requestId===id && e.type==='utterance').length,0)
  native.cancel(id)
})

test('uses sampled silence for closed list controls without authorizing actions on provisional text', async () => {
  const tone = Buffer.from(Float32Array.from({length:6400}, (_,i)=>.17*Math.sin(i*.32)).buffer)
  for (const [i, phrase] of [
    '点击已暂停按钮', '打开定时任务，然后点击已完成标签。', '进入插件中心选中技能分类',
    '打开知识库点击经验记忆选项卡', '点击已暂停再告诉我有几条', '打开插件中心点应用然后读出结果名称',
    '先帮我把图像工厂打开', '我想去插件中心。', '请带我到定时任务', '麻烦帮我回到工作首页',
    '劳驾，转到电子表格', '给我显示一下左侧边栏', '请把右边栏隐藏一下', '然后点 MCP 分类',
    '接下来切回表格', '顺手点开研究看板那一页', '调出知识库', '帮忙切去插件中心',
    '帮我把左侧边栏收起来','请切换到已完成这一栏','麻烦选一下全部标签页','帮忙选择技能这个选项',
    '把状态改成已开启','麻烦把任务类型换成组件任务','给我把类型切回全部类型。',
    '把状态改成全部','把任务类型改成全局任务','请把左边栏收起','帮我把右侧边栏展开',
    '请把任务状态调为已完成，再把任务类型改成全局任务','任务类型选择组件任务然后任务状态选已暂停',
    '把状态先选已开启，类型直接改成全部类型','麻烦把类型就设为全局任务状态调整到已暂停',
    '状态调到已完成任务类型调到组件任务','任务类型直接选全局任务，接着把状态就设为全部。',
    '把分类换成应用吧','赶紧把类别调到技能','快在分类里挑应用。','立刻展开左侧边栏','咱现在直接去演示文稿吧',
  ].entries()) {
    const id = 'command-cloud-choice-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    native.__testCommandAudio(16000,tone)
    native.__testResult(id,phrase,false,false)
    native.__testCommandAudio(16000,Buffer.alloc(16*280*4))
    native.__testTick(id,1,.28,true,0)
    native.__testTick(id,1.08,.36,true,0)
    await flush()
    assert.ok(!events.some(e=>e.requestId===id && e.type==='command-end'),phrase)
    native.__testCommandAudio(16000,Buffer.alloc(16*80*4))
    native.__testTick(id,1.10,.38,true,0)
    await flush()
    assert.equal(events.filter(e=>e.requestId===id && e.type==='command-end').length,1,phrase)
    assert.ok(!events.some(e=>e.requestId===id && e.type==='utterance'),phrase)
    native.__testResult(id,phrase,true,false)
    await flush()
    assert.deepEqual(events.filter(e=>e.requestId===id && e.type==='utterance').map(e=>e.text),[phrase])
    native.cancel(id)
  }
})

test('keeps a pending field name or a regrouped first amount with its spoken continuation',async()=>{
  const speech=ms=>native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:ms*16},(_,n)=>.16*Math.sin(.27*n)).buffer))
  const silence=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  const place=['东区','西城','河畔','新港'][randomInt(4)]
  const field=['销量','预算','访问量','库存'][randomInt(4)]
  const value=randomInt(14,68)
  const group=value+',000,000,000'
  const first='把'+place+'这一行的'+field+'改成'
  const col='麻烦把'+field+'这一列里'+place+'改成'
  const title='改一下当前卡片的标题'
  const heading='修改一下表格里'+field+'这一列的名字'
  for(const [i,[partial,complete]] of [
    [first+group,first+value+'1，滨江那行改成'+randomInt(104,240)],
    [col+group,col+value+'1，然后浦西改成'+randomInt(236,380)],
    [title,title+'，改成年度报告'+randomInt(30,200)],
    [heading,heading+'，换成上月'+field],
    [first+group,first+value+'1，先别改了'],
    [title,title+'，算了'],
    [heading,''],[first+group,'']
  ].entries()){
    const id='command-cloud-spoken-continuation-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      const span=partial.includes('000')?3980:2660
      speech(span)
      native.__testResult(id,partial,false,false)
      silence(820)
      native.__testTick(id,span/1000+.82,.82,true,0)
      await flush()
      const ends=()=>events.filter(e=>e.requestId===id&&['command-end','command-reset','utterance'].includes(e.type))
      assert.deepEqual(ends(),[],partial)
      if(complete){
        speech(1100)
        native.__testResult(id,complete,false,false)
        silence(920)
        native.__testTick(id,span/1000+2.84,.92,true,0)
      }else{
        silence(120)
        native.__testTick(id,span/1000+.94,.94,true,0)
      }
      await flush()
      assert.deepEqual(ends().map(e=>e.type),[/(?:别改|算了)/u.test(complete)?'command-reset':'command-end'],complete||partial)
    }finally{native.cancel(id)}
  }
})

test('does not add field-name grace to complete renames, large amounts with a second target or ordinary dictation',async()=>{
  const amount=randomInt(20,95)+',000,000,000'
  for(const [i,phrase] of [
    '改一下当前卡片的标题，改成客户分析','把这张卡片的标题改成年度名称',
    '换一下表头，库存改成发货量','把东门这一行的访问量改成'+amount+'，北岸改成217',
    '把南区这一行的销量改成'+amount+'就好','他说今年收入有'+amount+'元',
    '搜索这个数'+amount,'打开文件名为项目标题'
  ].entries()){
    const id='command-cloud-spoken-finish-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16*3560},(_,n)=>.16*Math.sin(.27*n)).buffer))
      native.__testResult(id,phrase,false,false)
      native.__testCommandAudio(16000,Buffer.alloc(16*720*4))
      native.__testTick(id,4.28,.72,true,0)
      await flush()
      const ends=events.filter(e=>e.requestId===id&&['command-end','command-reset'].includes(e.type))
      assert.equal(ends.length,1,phrase)
    }finally{native.cancel(id)}
  }
})

test('uses spoken pace to hold a reversible first clause for a correction or withdrawal',async()=>{
  const speech=ms=>native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.19*Math.sin(i*.22)).buffer))
  const silence=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for (const [i,[first,span,tail,restored]] of [
    ['选择已完成标签',1760,'，取消，保持原样'],
    ['给我切换到应用那个选项卡',2960,'，先别动'],
    ['把左侧边栏收起来',2140,'，等一下，先别动'],
    ['请你把右边栏打开一下',2080,'，接着把左边栏收起来'],
    ['麻烦折叠左侧边栏',1960,'，然后展开右侧栏'],
    ['帮我展开一下右侧栏',2160,'，等一下，先别动'],
    ['选经验记忆记',1540,'，我刚刚说错了，改选文件资料'],
    ['先点 MCP 这一栏一',2760,'说错了，改到技能','先点 MCP 这一栏'],
    ['请点文件资料那一栏栏',2620,'，先别点','请点文件资料那一栏'],
    ['帮我点技能分类分',2260,'，取消','帮我点技能分类'],
    ['先点已暂停这一栏这一',1580,'说错了，点击全部那个标签','先点已暂停这一栏'],
    ['点一下插件选项卡选项',1560,'，先别动','点一下插件选项卡'],
    ['点文件资料标签页页',1550,'，取消','点文件资料标签页'],
    ['请把状态就调成已开启',2420,'，再把类型设为组件任务'],
    ['请把类型直接选全局任务务',2700,'，接着把状态改成已暂停','请把类型直接选全局任务'],
    ['帮我把任务状态设为已完成完',2650,'，别改了','帮我把任务状态设为已完成'],
    ['任务类型调整为组件任务任务',2610,'，任务状态调整为全部','任务类型调整为组件任务'],
    ['状态就选已开启开',1700,'，取消','状态就选已开启'],
    ['状态筛选已暂停暂',2320,'，哎不对还是切到全部','状态先选已暂停'],
    ['状态帮我选已完成',2220,'，说反了，改成已暂停'],
    ['我要看插件',1480,'，我说反了，帮我选技能'],
    ['替我把任务类型切成全部类型',2920,'，状态选已暂停'],
    ['状态选全部',1360,'，搜索工作坊'],
    ['能不能帮我选一下 MCP 标签',3040,'，接着搜索框填上校历'],
    ['你可不可以帮我点已开启那个页签',3830,'，先别动'],
    ['把类型先换成组件任务',2460,'，然后状态切到已完成'],
    ['先调出知识库库',1700,'，再选文件资料','先调出知识库'],
    ['麻烦进入定时任务定时',2110,'，切到已完成','麻烦进入定时任务'],
    ['替我点开插件中心中',2180,'，先别切了','替我点开插件中心'],
    ['顺手帮我进一下插件中',1740,'心，然后点应用分类'],
    ['麻烦转到定时任',1250,'务，再选已完成'],
    ['请你打开计划任务，接着只看已暂停的任务',3880,'，再查找简报'],
    ['把定时任务打开只看已完成的任务',3170,'，在列表里搜一下报表'],
    ['你能不能帮我打开定时任务接着只看已开启的任务',4870,'，算了'],
    ['赶紧把定时任务打',2320,'开，然后选已暂停'],
    ['快去把知识库打开吧',2280,'，先别操作'],
    ['麻烦把类别换成插件',2300,'，再搜培训'],
    ['能帮我把列表里的关键词换成春季计划吗',4840,'，算了'],
    ['请把列表中的搜索词改成冬至吧',3510,'，再看看数量'],
    ['切换到插件中心',1700,'，选技能分类再搜音频'],
    ['替我回到知识库',1760,'，算了，先别动'],
    ['请进一下定时任务',2120,''],
    ['先去知识库',2440,''],
    ['切到已暂停那个页签',2300,''],
    ['点一下技能分类',1740,''],
    ['把类型直接设为全局任务',2780,''],
    ['把右边栏展开',1320,''],
  ].entries()){
    const id='command-cloud-instruction-grace-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try {
      speech(span)
      native.__testResult(id,first,false,false)
      silence(560)
      native.__testTick(id,span/1000+.56,.56,true,0)
      await flush()
      const ends=()=>events.filter(e=>e.requestId===id && ['command-end','command-reset','utterance'].includes(e.type))
      assert.equal(ends().length,0,first)
      const full=(restored??first)+tail
      if(tail){
        speech(900)
        native.__testResult(id,full,false,false)
        silence(740)
        native.__testTick(id,span/1000+2.20,.74,true,0)
      }else{
        silence(160)
        native.__testTick(id,span/1000+.72,.72,true,0)
      }
      await flush()
      const withheld=/别|取消|说[错反]|不对|算了/.test(tail)
      assert.deepEqual(ends().map(e=>e.type),[withheld?'command-reset':'command-end'],full)
      if(withheld)assert.equal(ends()[0].witness,full)
    } finally {native.cancel(id)}
  }
})

test('ends two fully assigned opposite sidebars on sampled quiet without shortening a missing object or a veto',async()=>{
  const speech=ms=>native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.19*Math.sin(i*.22)).buffer))
  const silence=ms=>native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for (const [i,[words,complete]] of [
    ['请你把右边栏展开来，然后把左侧栏折叠',true],
    ['替我把左侧边栏展开一下，把右侧边栏收起',true],
    ['将左侧栏隐藏接着把右边栏打开',true],
    ['把右边栏打开再把左侧栏展开',true],
    ['把右边栏展开来然后打开',false],
    ['把右边栏展开来然后把左侧栏打开，',false],
    ['把右边栏展开来然后把左侧栏文件夹打开',false],
    ['把左侧栏折叠再把左侧栏打开',false],
    ['把左侧栏展开然后别把右侧栏打开',false],
    ['把左侧栏展开然后把右侧栏收起然后打开',false],
    ['把左侧栏展开然后把右侧栏收起，再',false],
    ['把左侧栏展开然后把右侧栏收起再帮我打开',false],
  ].entries()) {
    const id='command-cloud-complete-panes-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try {
      speech(3380)
      native.__testResult(id,words,false,false)
      const ends=()=>events.filter(e=>e.requestId===id&&['command-end','utterance'].includes(e.type))
      silence(400)
      native.__testTick(id,3.78,.40,true,0)
      await flush()
      assert.equal(ends().length,0,words)
      native.__testTick(id,4.02,.64,true,0)
      await flush()
      assert.equal(ends().length,0,words+' without new PCM')
      silence(200)
      native.__testTick(id,4.08,.70,true,0)
      await flush()
      assert.deepEqual(ends().map(e=>e.type),complete?['command-end']:[],words)
    } finally {native.cancel(id)}
  }
})

test('does not extend a quick navigation, a final particle or an already specified second step',async()=>{
  for (const [i,[text,span]] of [
    ['请帮我切换到定时任务',1430],['切换到表格',1800],['去插件中心吧',1720],
    ['打开知识库然后点击经验记忆',3920],['把状态改成已完成然后类型调成全局任务',4620],
    ['请你把右边栏打开一下',1510],['麻烦折叠左侧边栏',1260],['打开左侧栏',1550],
    ['麻烦展开右侧栏吧',2440],['折叠左侧栏再展开右侧栏',3170],
    ['点应用这一栏一',900],['选一下已完成这一栏吧',2390],['请选一下技能分类然后搜日历',3150],
    ['帮我选技能选项卡呀',2150],['点文件资料这一栏就好',2330],['选应用那一栏这一类',2300],
    ['请把状态就改成已完成吧',2740],['任务类型调整成全局任务啊',2660],
    ['帮我把类型直接设为全部类型类',1120],['类型改为组件任务再选已完成完',3150],
    ['请把列表中的搜索词改成日程吧',1950],['把列表中的搜索词换成收据',3520],
    ['快把知识库打开吧',1120],['替我把分类改成应用吧',1330],['请把表里的数量改成八吧',3400],
    ['请把列表里的标题改为清单吧',3160],['请把列表里的检索词改成甜点再选技能吧',4210],
    ['去定时任务只看已完成的任务',1700],['打开定时任务只看已暂停的任务吧',3640],
    ['把定时任务打开只看已完成的任务再查找培训',4680],['打开插件中心，点击应用标签',3140],
    ['先打开定时任务，再筛选已完成的任务，读一下名称',5120],
  ].entries()){
    const id='command-cloud-final-lead-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try {
      native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:span*16},(_,n)=>.16*Math.sin(.27*n)).buffer))
      native.__testResult(id,text,false,false)
      native.__testCommandAudio(16000,Buffer.alloc(16*480*4))
      native.__testTick(id,span/1000+.48,.48,true,0)
      await flush()
      assert.deepEqual(events.filter(e=>e.requestId===id &&
        ['command-end','command-reset','utterance'].includes(e.type)).map(e=>e.type),['command-end'],text)
    } finally {native.cancel(id)}
  }
})

test('keeps a short pause inside a slow list journey without delaying ordinary fast navigation',async()=>{
  const audio = ms => native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.17*Math.sin(i*.32)).buffer))
  const silence = ms => native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for(const [i,[phrase,span,more,slowDestination]] of [
    ['现在转到插件中心',2020,'再点技能分类'],
    ['把知识库调出来',1680,'接着选中经验记忆'],
    ['先去定时任务',1440,'然后点击已完成按钮'],
    ['把插件中心打开',2100,null],
    ['麻烦进入知识库',1260,null],
    ['麻烦进入知识库',2280,null,true],
    ['去知识库',560,''],
    ['把插件中心调出来',1100,''],
    ['给我显示右侧边栏',2020,''],
    ['现在转到电子表格',2020,''],
  ].entries()){
    const id='command-cloud-cadence-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    audio(span)
    native.__testResult(id,phrase,false,false)
    silence(380)
    native.__testTick(id,span/1000+.38,.38,true,0)
    await flush()
    const ends=()=>events.filter(e=>e.requestId===id && e.type==='command-end').length
    assert.equal(ends(),more===''?1:0,phrase)
    if(more){
      audio(620)
      native.__testResult(id,phrase+more,false,false)
      silence(460)
      native.__testTick(id,span/1000+1.46,.46,true,0)
      await flush()
      assert.equal(ends(),1,phrase)
    }else if(more===null){
      silence(80)
      native.__testTick(id,span/1000+.46,.46,true,0)
      await flush()
      if(slowDestination){
        assert.equal(ends(),0,phrase)
        silence(240)
        native.__testTick(id,span/1000+.70,.70,true,0)
        await flush()
      }
      assert.equal(ends(),1,phrase)
    }
    assert.ok(!events.some(e=>e.requestId===id && e.type==='utterance'),phrase)
    const final=phrase+(more??'')
    native.__testResult(id,final,true,false)
    await flush()
    assert.deepEqual(events.filter(e=>e.requestId===id && e.type==='utterance').map(e=>e.text),[final])
    native.cancel(id)
  }
})

test('keeps a short introduction or recent undo with its continuation without delaying a complete command',async()=>{
  const audio = ms => native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.17*Math.sin(i*.33)).buffer))
  const pause = ms => native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for(const [i,[head,ms,full,blocked]] of [
    ['我只是在念这句话',740,'我只是在念这句话，打开笔记',true],
    ['先别动，我现在读个例子',720,'先别动，我现在读个例子，切到工作首页',true],
    ['我看看',580,'我看看，查一下南区的库存',false],
    ['我正看着表格呢',580,'我正看着表格呢，把南区的销量改成56',false],
    // A complete status question still goes to the read-only path.
    ['问一下',590,'问一下，现在选的是哪个标签？',false],
    ['请把刚才改的撤了',620,'请把刚才改的撤了，恢复原状',false],
    ['看板上刚才改的最后一处帮我撤',610,'看板上刚才改的最后一处帮我撤回，先别操作',true],
    ['刚才最后修改的那处给我撤掉',600,'刚才最后修改的那处给我撤掉，其他地方都照旧',false],
    // An unqualified final 撤回 retains the native cancellation veto.
    ['把刚刚改的撤回',610,null,true],
    ['把刚刚改的撤了',610,null,false],
    ['我现在举个例子',780,null,true],
    ['把刚刚改的撤了，其他都不变',490,'',false],
    ['帮我把当前卡片高度设为220像素',490,null,false],
    ['帮我把当前卡片高度设为220像素吧',490,'',false],
    ['把刚才做的那一步撤掉，恢复原样',480,'',false],
    ['把刚刚改的撤回，其他都不变',490,'',true],
    ['把刚才做的那一步撤回，恢复原样',480,'',true],
    ['打开笔记',450,'',false],
  ].entries()){
    const id='command-cloud-recent-undo-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      audio(1990)
      native.__testResult(id,head,false,false)
      pause(ms)
      native.__testTick(id,1.99+ms/1000,ms/1000,true,0)
      await flush()
      const ends=()=>events.filter(e=>e.requestId===id&&['command-end','command-reset','utterance'].includes(e.type))
      if (full!==''){
        assert.equal(ends().length,0,head)
        if(full){
          audio(740)
          native.__testResult(id,full,false,false)
        }
        pause(920)
        native.__testTick(id,2.91+ms/1000+(full ? .74 : 0),.92,true,0)
        await flush()
      }
      assert.deepEqual(ends().map(e=>e.type),[blocked?'command-reset':'command-end'],full||head)
      if(blocked)assert.equal(ends()[0].witness,full||head)
    }finally{native.cancel(id)}
  }
})

test('reports just the unused navigation pause after a native final without delaying the stream',async()=>{
  for (const [i,[phrase,ms,quiet,min,max]] of [
    ['切回研究看板',1260,460,25,108],
    ['打开工作首页',1740,380,195,300],
    ['把插件中心的页面打开',2680,450,177,248],
    ['将当前界面转到研究看板',2950,410,205,289],
    ['调出工作首页的页面',2540,420,203,278],
    ['去下定时任务那个页面',2640,485,141,213],
    ['把知识库的页面打开，别动',3020,910,0,0],
    ['打开工作首页的页面介绍',2810,480,0,0],
    ['进入演示文稿',820,380,0,0],
    ['打开工作首页',1740,860,0,0],
    ['搜索项目记录',1740,620,0,0],
    ['切到聊天吧',1400,500,90,180],
    ['先打开左侧的笔记',1320,460,260,330],
    ['先展开底部面板',900,500,220,300],
    ['收起一下左边栏',1220,500,169,242],
    ['把右侧栏打开',1240,680,0,70],
    ['嘿，赶紧把右边那个边栏收起来呗。',2060,500,163,242],
    ['请把左侧的这个侧边栏给展开一下吧',1960,500,163,242],
    ['麻烦把右边边栏给展开一下',1780,500,163,242],
    ['嘿，赶紧把右边那个边栏收起来呗，别动',2400,920,0,0],
    ['把左边那个边栏里的报告给展开',2260,935,0,0],
    ['折叠右边栏',720,820,0,0],
    ['显示底部面板',860,440,233,312],
    ['打开左侧栏的笔记',1050,500,0,0],
    ['先打开左侧的插件中心',1940,850,0,0],
    ['请打开左侧的研究看板',2480,470,155,225],
    ['点一下左边的聊天',1110,480,0,0],
    ['先打开左侧的工作记录',1920,470,0,0],
    ['先打开右侧的演示文稿',2000,470,0,0],
    ['先搜索项目记录',1950,600,0,0],
    ['麻烦你给我换回文件资料标签',3020,480,222,291],
    ['我要看全部这一栏',1900,590,109,188],
    ['切到技能',680,720,0,52],
    ['帮我点一下已暂停标签页',1600,580,118,196],
    ['把 MCP 那个页签打开',1400,880,0,0],
    ['帮我搜索已开启标签',1850,560,0,0],
    ['先别切到经验记忆那个页签',2410,950,0,0],
  ].entries()){
    const id='command-cloud-cadence-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      native.__testCommandAudio(16000,Buffer.alloc(16000*4))
      native.__testCommandAudio(16000,Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.12*Math.sin(.31*i)).buffer))
      native.__testResult(id,phrase,false,false)
      native.__testCommandAudio(16000,Buffer.alloc(quiet*16*4))
      native.__testTick(id,1+(ms+quiet)/1000,quiet/1000,true,0)
      native.__testResult(id,phrase,true,false)
      await flush()
      const all=events.filter(e=>e.requestId===id)
      if(phrase.endsWith('别动')||phrase.startsWith('先别')){
        assert.ok(all.every(e=>e.continuationMs===undefined))
        // A veto can reach the controller as the whole wording, but
        // cannot complete an admitted cloud command or trim the veto.
        assert.equal(all.find(e=>e.type==='utterance')?.text,phrase)
        assert.equal(all.some(e=>e.type==='command-end'),false)
        continue
      }
      const end=all.findIndex(e=>e.type==='command-end')
      assert.ok(end>=0 && end<all.findIndex(e=>e.type==='utterance'),phrase)
      assert.ok(all.every(e=>e.type==='utterance'||e.continuationMs===undefined))
      const result=all.find(e=>e.type==='utterance')
      assert.equal(result?.text,phrase)
      const remaining=result.continuationMs??0
      assert.ok(remaining>=min && remaining<=max,phrase+' '+remaining)
    }finally{native.cancel(id)}
  }
})

test('keeps slow list destinations together with a following choice using measured speech cadence',async()=>{
  const audio = ms => native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.17*Math.sin(i*.33)).buffer))
  const pause = ms => native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for(const [i,[prefix,ms,full]] of [
    ['给我切换到知识',2100,'给我切换到知识库，然后选文件资料标签'],
    ['请带我去计划任务',1860,'请带我去计划任务，接着点已完成选项'],
    ['劳驾进入插件中',1880,'劳驾进入插件中心，再选择技能分类'],
    ['带我去芝士',1640,'带我去知识库，点经验记忆按钮'],
    ['回到定时任',1460,null],
    ['带我去定时任务',850,''],
    ['请切换到笔记',1950,''],
    // At 216 ms per syllable the lead allowance has elapsed. At
    // 268 ms it is still open at 540 ms and must end by 720 ms.
    ['打开知识库',1080,''],
    ['打开知识库',1340,null],
  ].entries()){
    const id='command-cloud-listlead-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    audio(ms)
    native.__testResult(id,prefix,false,false)
    pause(540)
    native.__testTick(id,ms/1000+.54,.54,true,0)
    await flush()
    const ends=()=>events.filter(e=>e.requestId===id&&e.type==='command-end').length
    assert.equal(ends(),full===''?1:0,prefix)
    if(full){
      audio(940)
      native.__testResult(id,full,false,false)
      pause(470)
      native.__testTick(id,ms/1000+1.95,.47,true,0)
    }else if(full===null){
      pause(180)
      native.__testTick(id,ms/1000+.72,.72,true,0)
    }
    await flush()
    assert.equal(ends(),1,prefix)
    assert.ok(!events.some(e=>e.requestId===id && e.type==='utterance'),prefix)
    if(full){
      native.__testResult(id,full,true,false)
      await flush()
      assert.deepEqual(events.filter(e=>e.requestId===id && e.type==='utterance').map(e=>e.text),[full])
    }
    native.cancel(id)
  }
})

test('uses the speaker’s pace for a short table preface, addressed filter or page transfer', async()=>{
  const label=['卡片','组件'][randomInt(2)]
  const edge=['宽度','高度'][randomInt(2)]
  const other=edge==='宽度'?'高':'宽'
  const first='把当前'+label+'的'+edge+'改成'+randomInt(200,440)
  const amount=randomInt(117,286)
  const audio = ms => native.__testCommandAudio(16000,
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.16*Math.sin(i*.26)).buffer))
  const pause = ms => native.__testCommandAudio(16000,Buffer.alloc(16*ms*4))
  for(const [i,[prefix,ms,gap,continuation,blocked]] of [
    ['状态那一栏',1530,740,'，给我看已开启'],
    ['任务类型这一项',1820,705,'，换为全局任务'],
    ['嘿，搭档',1110,650,'，请把右侧边栏展开吧'],
    ['换个关键词',1300,735,'，查一下季度报告'],
    ['刚才那个编辑',1700,660,'，往回撤一步'],
    ['左侧那里',1240,670,'，给我展开吧'],
    ['右边那列',1270,690,'，给我展开吧'],
    ['右边那一栏',1360,680,null],
    ['搜索关键词',1200,490,''],
    ['我说的是状态那一栏',2100,490,'',true],
    ['状态那一栏选已完成',1100,490,''],
    ['换个关键词查年度报告',2570,490,''],
    ['把左侧那里展开吧',921,490,''],
    ['状态那',1350,730,'一栏请换为已开启'],
    ['换一下关键',1260,730,'词，请搜年终总结'],
    ['刚才那个编',1200,690,'辑，帮忙还原原样'],
    ['我在读刚才那个编辑',2410,480,''],
    ['调到搜索框那里',1020,490,''],
    ['看表呢',1240,660,'，把北苑那行的订单数设为23件'],
    ['看表呢，把北苑那行的订单数设为23',3360,630,'，江心也设为27'],
    ['看表呢，把北苑那行的订单数设为23',3360,630,null],
    ['看表',850,680,'，海淀的客流量是多少'],
    ['看看云桥那行',1740,740,'，把库存改成287'],
    ['我看一下华南这一行',2430,760,'，进货量是多少'],
    ['看表格里云台客流量那个格子',4080,730,'，改成87'],
    ['请看一下这张表里南海这一列',3210,690,'，再帮我看下总额是多少'],
    ['我看看东区这行',2180,740,null],
    ['看看西区那行',920,490,''],
    ['看看白云那行的订单数是多少',3380,490,''],
    ['看表格里的金额那个格子改成36',3800,490,''],
    ['麻烦你帮我从知识库转到插件中心',3620,740,'，好吗'],
    ['请你离开定时任务，再进知识库那一页',3880,740,'，看看文件资料'],
    ['能帮我打开一下定时任务',3020,540,'吗，马上过去'],
    ['帮我把任务状态筛选成已完成吧',4140,580,'，再搜培训'],
    ['赶紧把任务类型调到全局任务',3660,540,'，再把状态换成已暂停'],
    ['麻烦你把岳麓这一列的订购数改成185',5020,580,'，江滨改成225'],
    ['帮我把状态改成全部',1160,480,''],
    ['请你从知识库转到插件中心',1670,480,''],
    ['能帮我打开一下定时任务',1640,480,''],
    ['帮我把任务状态筛成已完成再搜培训',5180,480,''],
    ['帮我把岳麓这行的订购数改成185，江滨改成225',5860,480,''],
    ['麻烦帮我从知识库去插件中心，然后选择技能',5800,480,''],
    ['帮我把任务类型换成组件任务吧',4200,540,null],
    ['请从插件中心切去知识库',2800,740,null],
    ['嗯，把分类换成应',1740,565,'用，接着搜财务'],
    ['把分类改成MC',1510,620,'P再搜索工具箱'],
    [first,4320,840,'，'+other+'设为'+randomInt(201,410)+'像素'],
    [first,4320,840,null],
    [first,2410,760,''],
    [first+'像素',4320,720,''],
    [first+'，'+other+'设为224',6200,510,''],
    ['把分类改成M',2180,570,'CP，再搜索会议'],
    ['你先选分类里面的应',2860,560,'用，然后搜行程'],
    ['你把状态设成全',1970,580,'部，再找排期'],
    ['任务类型要全部类',3140,580,'型，状态也选全部'],
    ['组件任务那个类型，状态',3920,610,'也切到全部'],
    ['把右侧边栏收集',2580,600,null],
    ['我看一下表格，把西湖的到货量改成'+amount,3870,560,'，江南的到货量改成'+randomInt(118,243)],
    ['那对，赶紧把采购量里桥南改成'+amount,4590,560,'，海湾改成150'],
    ['帮我把销售量这一列离东城改成'+amount,4200,605,'，大港改为226'],
    ['我看一下表格，把西湖的到货量改成'+amount,3810,690,''],
    ['我看一下表格，把西湖的到货量改成'+amount+'件',3810,540,''],
    ['把状态设成全部了',1990,510,''],
    ['输入把分类改成M',2200,540,''],
    ['类别我想看插件',1750,645,'，检索词换成图片'],
    ['我要看到已完成状态的条',1660,520,'目，再找年报'],
    ['去定时任务里把状态改成已开启',2940,590,'，搜索月末'],
    ['把右上那块组件的宽调到375',3080,650,'，高改到245'],
    ['替我将海东的订购量换成213',2940,595,'，西岭换成124'],
    ['改下表头',1020,600,'，总额换成当月金额'],
    ['请把分类设成应用',1780,635,null],
    ['把分类设成应用',760,490,''],
    ['把分类设成应用吧',2170,490,''],
    ['把右上那张卡片的高度改成213像素',3500,815,''],
    ['把左下卡片的宽改成282，高改成276',4250,490,''],
    ['把客流量列里东门改成223',2380,720,'，滨江改成220'],
    ['把客流量列表东门改成223',2380,720,'，滨江改成220'],
    ['把东湖这一项的退货量改成251',2810,740,'，海滨那项改成223'],
    ['请把青山那条记录的金额调到151',3140,700,null],
    ['把进货量那一栏里东港设为九十七',3020,740,'，高新设为三十'],
    // The last word of a live partial may change before a resumption.
    // Keep the actual complete transcript, never supply the second field.
    ['哎，赶紧把江东那行的销售量设为162',3260,650,'，中原那行也设为179'],
    ['麻烦看着表格，把进货额里云山调到80',3680,620,'，天湖调到65'],
    ['快把退货量力海滨改成151',2740,720,'，桃花改成123'],
    ['把合同额里湖西改成95',2440,645,null],
    ['看下表格，把月订单东区改成26',3120,660,'，北区改成35'],
    ['马上把现在这个卡片的歌设为390',3150,620,'，宽设为500'],
    ['请将营业分析组件高度调到325',3180,620,'，宽度调到400'],
    ['你看我把销售额里江北设成69',3430,490,''],
    ['输入把销售量里西街改成269',2770,490,''],
    ['把销售额里南站改成220，北站改成79',3300,490,''],
    ['把销售额里南站改成220元',2740,490,''],
    ['把销售额里南站改成220',1220,490,''],
    ['我看看这个表格',2060,700,'，把仓库的列名改成库房'],
    ['我看看那个表格',1880,490,''],
    ['现在选中那',2020,790,'块卡片，高度再调到'+amount],
    ['当前选中的这张卡',2490,775,'，宽度改成330像素吧'],
    ['已经选中那块卡片',2460,775,null],
    // An open first dimension already has its own 680 ms hold.
    ['把当前选中这张卡的宽改成300像素',3870,540,'，高调成220'],
    ['把当前选中这张卡的宽改成300像素',3870,715,''],
    ['把当前选中这张卡的宽改成300像素吧',3870,540,''],
    ['改一下发货量',1780,600,'，西山改成'+amount],
    ['帮我改一下到货额',2070,630,'，南湖是34'],
    ['改下库存',1230,705,null],
    ['改一下发货量，先别改',2370,530,'',true],
    ['把到货量改成120件',2710,520,''],
    ['搜索栏里输入改一下发货量',3260,520,''],
    ['改一下发货量',940,540,''],
    ['我看看这表',1450,680,'，把库存列改名'],
    ['先看一下新城那',2010,630,'行，加五件'],
    ['我看一下江东那一',2280,695,'条记录的订单数是多少'],
    ['看看那边的表格',2370,490,''],
    ['把订单量这列中江北改成102吧',2690,510,''],
    ['把订单量这列中江北改成102，南岸改成120',4480,510,''],
    ['把订单量这列中江北改成102',1240,510,''],
    ['把表格中C2改成123',2820,510,''],
    ['在知识库搜索把销量列里南岸改成128',3240,510,''],
    ['帮我把东湖的到货量改成329份',3190,490,''],
    ['帮我把东湖的到货量改成329，海淀的改成191',4710,490,''],
    ['搜索框里输入把分类换成技能',3700,490,''],
    ['我要看到已完成状态的条目，然后搜索年末',3400,490,''],
  ].entries()){
    const id='command-cloud-pace-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      const ends=()=>events.filter(e=>e.requestId===id&&['command-end','command-reset'].includes(e.type))
      audio(ms)
      native.__testResult(id,prefix,false,false)
      pause(gap)
      native.__testTick(id,(ms+gap)/1000,gap/1000,true,0)
      await flush()
      assert.equal(ends().length,continuation===''?1:0,prefix)
      if(continuation){
        audio(1460)
        native.__testResult(id,prefix+continuation,false,false)
        pause(560)
        native.__testTick(id,(ms+gap+2020)/1000,.56,true,0)
      }else if(continuation===null){
        pause(900-gap)
        native.__testTick(id,ms/1000+.9,.9,true,0)
      }
      await flush()
      assert.equal(ends().length,1,prefix)
      assert.equal(ends()[0].type,blocked?'command-reset':'command-end',prefix)
      if(continuation){
        native.__testResult(id,prefix+continuation,true,false)
        await flush()
        assert.deepEqual(events.filter(e=>e.requestId===id&&e.type==='utterance').map(e=>e.text),
          [prefix+continuation],prefix)
      }
    }finally{native.cancel(id)}
  }
})

test('keeps a slow round amount until its ones digit or a real end of speech',async()=>{
  const feed=(ms,voice)=>native.__testCommandAudio(16000,voice?
    Buffer.from(Float32Array.from({length:16*ms},(_,i)=>.16*Math.sin(i*.26)).buffer):
    Buffer.alloc(16*ms*4))
  for(const [i,[head,first,last,ms,hold]] of [
    ['请将东湖那行订购数调到','240','246吧',4360,true],
    ['把南山的预算改成','90','94',3180,true],
    ['把C4改成','160','169',2600,true],
    ['把访问量这一列的江北设为','三百二十','三百二十六',4540,true],
    ['把北湖的客流量换成','200',null,4120,true],
    ['把北湖的客流量换成','207',null,4120,false],
    ['把北湖的客流量换成','200吧',null,4120,false],
    ['把销量改成','80',null,920,false],
    ['请把B2改成90再把C2改成','300',null,5260,false],
    ['在列表里搜索','160',null,3120,false],
  ].entries()){
    const id='command-cloud-round-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    try{
      const ends=()=>events.filter(e=>e.requestId===id && ['command-end','command-reset'].includes(e.type))
      feed(ms,true)
      native.__testResult(id,head+first,false,false)
      feed(580,false)
      native.__testTick(id,ms/1000+.58,.58,true,0)
      await flush()
      assert.equal(ends().length,hold?0:1,head+first)
      if(last){
        feed(530,true)
        native.__testResult(id,head+last,false,false)
        feed(510,false)
        native.__testTick(id,ms/1000+1.62,.51,true,0)
      }else if(hold){
        feed(240,false)
        native.__testTick(id,ms/1000+.82,.82,true,0)
      }
      await flush()
      assert.deepEqual(ends().map(e=>e.type),['command-end'],head)
      native.__testResult(id,head+(last??first),true,false)
      await flush()
      assert.deepEqual(events.filter(e=>e.requestId===id && e.type==='utterance').map(e=>e.text),[head+(last??first)])
    }finally{native.cancel(id)}
  }
})

test('does not shorten pauses for literals, narration, partial option names or controls outside the list',async()=>{
  const tone=Buffer.from(Float32Array.from({length:6400},(_,i)=>.17*Math.sin(i*.31)).buffer)
  for(const [i,phrase] of ['点击已暂停', '点击发送按钮','搜索已暂停按钮','输入点击已暂停按钮','点击已完成标签，',
    '他说点击已暂停按钮','打开定时任务点击技能标签','点技能搜排版','不对，别点击已完成标签','点击已完成标签？',
    '任务类型切到组件','任务状态选全部，','帮我把状态切到已开启再','状态改成全局任务',
    '把状态改成已暂停，等等','把任务状态改成已完成吗','你说任务类型改成组件任务','把类型改成全部类型然后打开',
    '能不能把分类改成应用','把分类换成应用，再搜','把类别调到技能吗','把分类换成插件中心','在分类里挑一个',
    '他说把分类选成技能','搜索把分类换成应用','把分类选成应用然后打开','把任务分类切到已开启','把分类改成技能，',
    '输入把任务状态切到全部','把状态调到已完成再改成已暂停','状态切到全部再把类型换成','类型选全局任务类型选组件任务',
    '任务状态选全部任务类型设为全局','状态直接改到已暂停类型调为已完成','任务类型选组件任务状态选已开启等一下',
    '你看任务类型先选全局任务状态设为已暂停','任务类型选组件任务状态选已开启再',
    '选择全部','选择全部按钮','选择全部然后删除','选中全部选项','切回知识库然后','点开笔记里的',
    '调出研究看板，','顺手点开浏览器','调出知识库之后，先别操作','选一下全部标签，再',
    '我想去插件中心，','先帮我把图像工厂打开再','请带我到定时任务吗','请把右边栏隐藏一下好不好',
    '我说先把左侧栏打开','请把笔记打开然后点','我想去知识库里搜索合同','请先别转到电子表格'].entries()){
    const id='command-cloud-no-rush-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    native.__testCommandAudio(16000,tone)
    native.__testResult(id,phrase,false,false)
    native.__testCommandAudio(16000,Buffer.alloc(16*360*4))
    native.__testTick(id,1,.36,true,0)
    await flush()
    assert.ok(!events.some(e=>e.requestId===id && (e.type==='command-end'||e.state==='transcribing')),phrase)
    native.cancel(id)
  }
})

test('waits through provisional punctuation and rejects a shortened final that dropped the unfinished step',async()=>{
  const tone=Buffer.from(Float32Array.from({length:6400},(_,i)=>.17*Math.sin(i*.31)).buffer)
  for(const [i,[partial,final,complete]] of [
    ['打开定时任务然后。','打开定时任务',false],
    ['打开定时任务再点','打开定时任务',false],
    ['打开插件中心选中，','打开插件中心',false],
    ['现在转到插件中心再帮我选，','现在转到插件中心',false],
    ['顺手帮我回到知识库接着选中。','顺手帮我回到知识库',false],
    ['把插件中心调出来再点一下','把插件中心调出来',false],
    ['点击已暂停按钮再搜','点击已暂停按钮',false],
    ['点击已开启再告诉我。','点击已开启',false],
    ['点击已暂停再搜索。','点击已暂停，再搜索晨报',true],
    ['进入插件中心然后点击','进入插件中心然后点击技能',true],
    ['进入插件中心然后点击','停一下',true],
  ].entries()){
    const id='command-cloud-wait-'+i
    native.start(id,'zh-CN')
    native.__testAuthorize(id)
    native.__testCommandAudio(16000,tone)
    native.__testResult(id,partial,false,false)
    native.__testCommandAudio(16000,Buffer.alloc(16*620*4))
    native.__testTick(id,1.1,.62,true,0)
    await flush()
    assert.ok(!events.some(e=>e.requestId===id && (e.type==='command-end'||e.state==='transcribing')),partial)
    native.__testCommandAudio(16000,Buffer.alloc(16*280*4))
    native.__testTick(id,1.38,.90,true,0)
    native.__testResult(id,final,true,false)
    await flush()
    const outcomes=events.filter(e=>e.requestId===id && ['utterance','input-incomplete'].includes(e.type))
    assert.deepEqual(outcomes.map(e=>e.type),[complete?'utterance':'input-incomplete'],partial)
    native.cancel(id)
  }
})
