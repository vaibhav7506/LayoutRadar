import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'apps/extension/dist');
const manifest = JSON.parse(await readFile(resolve(dist, 'manifest.json'), 'utf8'));
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));

if (manifest.manifest_version !== 3) throw new Error('The production manifest is not MV3.');
if ('host_permissions' in manifest) throw new Error('Mandatory host permissions are not allowed.');
if (!Array.isArray(manifest.optional_host_permissions)) {
  throw new Error('Optional host permissions are missing.');
}
if (manifest.version !== packageJson.version)
  throw new Error('Package and manifest versions differ.');
const allowedPermissions = new Set(['activeTab', 'scripting', 'storage', 'sidePanel', 'tabs']);
for (const permission of manifest.permissions ?? []) {
  if (!allowedPermissions.has(permission)) throw new Error(`Unexpected permission: ${permission}`);
}
if (manifest.content_security_policy?.extension_pages.includes('http')) {
  throw new Error('Extension CSP allows a remote source.');
}

const referencedArtifacts = [
  manifest.background?.service_worker,
  manifest.side_panel?.default_path,
  'assets/content.js',
  ...Object.values(manifest.icons ?? {}),
];

for (const artifact of referencedArtifacts) {
  if (typeof artifact !== 'string') throw new Error('A manifest artifact path is invalid.');
  await access(resolve(dist, artifact));
}

for (const artifact of ['sidepanel.html', 'assets/background.js', 'assets/content.js']) {
  const contents = await readFile(resolve(dist, artifact), 'utf8');
  const remoteExecutable = artifact.endsWith('.html')
    ? /<(?:script|link)\b[^>]*(?:src|href)=["']https?:\/\//iu.test(contents)
    : /\b(?:import|fetch|importScripts|Worker)\s*\(\s*["'`]https?:\/\//u.test(contents);
  if (remoteExecutable) throw new Error(`Remote executable reference in ${artifact}.`);
}

console.log('Verified MV3 manifest, optional-only host access, and production entry artifacts.');
