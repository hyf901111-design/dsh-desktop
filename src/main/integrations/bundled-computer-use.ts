import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IntegrationState, PluginInstall } from '../../shared/integrations';

const macComputerUse = {
    id: 'builtin:computer-use-peekaboo', backend: 'peekaboo', executable: 'peekaboo', name: '电脑控制',
    description: '通过自然语言操作电脑应用，支持界面识别、窗口切换、鼠标键盘输入、截图与文件交互，协助完成跨应用任务。',
    requirements: '需要辅助功能与屏幕录制权限'
} as const;
const linuxComputerUse = {
    id: 'builtin:computer-use-linux', backend: 'cua-linux', executable: 'cua-driver-linux', name: '电脑控制',
    description: '通过自然语言操作 Linux 电脑应用，支持窗口识别、截图、鼠标键盘输入和辅助功能操作。可用能力取决于桌面会话。',
    requirements: '需要 X11 或受支持的 Wayland 图形会话及桌面授权'
} as const;
const windowsComputerUse = {
    id: 'builtin:computer-use-windows', backend: 'cua-windows', executable: 'ework-computer-use-win.exe', name: '电脑控制',
    description: '在已解锁的 Windows 桌面观察指定应用窗口，并经任务授权在前台执行鼠标键盘操作。',
    requirements: '需要 Windows x64 客户端及已解锁的交互式桌面'
} as const;
export function computerUsePluginForPlatform(platform = process.platform, arch = process.arch) {
    if (platform === 'darwin') return macComputerUse;
    if (platform === 'linux' && (arch === 'x64' || arch === 'arm64')) return linuxComputerUse;
    if (platform === 'win32' && arch === 'x64') return windowsComputerUse;
}
const active = computerUsePluginForPlatform();
export const COMPUTER_USE_PLUGIN_ID = active?.id ?? macComputerUse.id;
export const DEFAULT_COMPUTER_USE_PLUGIN_ID = COMPUTER_USE_PLUGIN_ID;
export const COMPUTER_USE_PLUGINS = active ? [active] : [];
export const isComputerUsePlugin = (id: string) => id === macComputerUse.id || id === linuxComputerUse.id || id === windowsComputerUse.id;
export type BundledComputerUse = { packageRoot: string; version: string; digest: string };
export async function loadBundledComputerUse(packageRoot?: string): Promise<BundledComputerUse | undefined> {
    if (!packageRoot) return;
    const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
    if (manifest.name !== 'dsh-integration-runtime' || manifest.version !== '0.1.0') throw Error('Computer Use bundle version mismatch');
    const tool = await readFile(join(packageRoot, 'computer-use-tools.js'));
    return { packageRoot, version: manifest.version, digest: createHash('sha256').update(tool).digest('hex') };
}
export function computerUsePlugin(bundle: BundledComputerUse, owner: string, state: IntegrationState, pluginId: string = COMPUTER_USE_PLUGIN_ID): PluginInstall {
    const candidate = COMPUTER_USE_PLUGINS.find(item => item.id === pluginId);
    if (!candidate) throw Error('未知电脑控制插件');
    const preferences = state.bundledPluginPreferences?.[owner];
    const preference = preferences?.[pluginId] ?? (pluginId !== macComputerUse.id ? preferences?.[macComputerUse.id] : undefined);
    return { id: pluginId, packageId: '@ework/dsh-computer-use-' + candidate.backend, name: candidate.name,
        description: candidate.description,
        sourceId: 'builtin', version: bundle.version, digest: bundle.digest,
        owner: 'bundled', ownerAccountId: owner, enabled: preference?.enabled ?? pluginId === DEFAULT_COMPUTER_USE_PLUGIN_ID,
        skillIds: [], toolBindings: [], installState: 'installed', revision: 1 + (preference?.revision ?? 0),
        packageRoot: bundle.packageRoot, createdAt: 0 };
}
