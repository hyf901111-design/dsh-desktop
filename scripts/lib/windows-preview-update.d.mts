import type { UpdateInfo } from 'builder-util-runtime'

export const windowsPreviewManifestPath: string
export const windowsPreviewInstaller: string
export const windowsPreviewChannel: string
export const windowsPreviewManifestLimit: number
export function readPreviewUpdateConfig(input: unknown): { publicKey: string; origin: string }
export function previewManifestPayload(input: unknown): UpdateInfo
export function verifyPreviewUpdateManifest(text: string, publicKey: string): UpdateInfo
