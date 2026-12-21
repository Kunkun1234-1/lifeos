import { createHash } from 'node:crypto';
import { createReadStream, constants } from 'node:fs';
import { chmod, copyFile, link, lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import local from '../apps/desktop/local-model.cjs';

// Install only the verified, separately downloaded weight file. Use an atomic
// link so even a concurrent installation cannot overwrite an existing file.
if (process.platform !== 'darwin' || process.argv.length !== 3) {
  console.error('在 Mac 上运行 node scripts/install-desktop-model.mjs <已下载的 GGUF 文件>');
  console.error(local.url);
  process.exit(1);
}
const source = resolve(process.argv[2]);
const appDir = join(homedir(), 'Library', 'Application Support', 'LifeOS');
const folder = join(appDir, 'models');
const destination = join(folder, local.fileName);
async function ownFolder(path) {
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.uid !== process.getuid()) throw new Error('请检查 LifeOS 目录和权限。');
}
async function valid(path) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size !== local.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === local.sha256;
}
await ownFolder(appDir);
if (!await valid(source)) throw new Error('模型文件校验失败，未安装。');
await mkdir(folder, { recursive: true, mode: 0o700 });
await ownFolder(folder);
const work = await mkdtemp(join(folder, '.install-'));
try {
  const file = join(work, local.fileName);
  await copyFile(source, file, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  await chmod(file, 0o600);
  if (!await valid(file)) throw new Error('复制后校验失败，未安装。');
  try {
    await link(file, destination);
    console.log('已安装 Qwen3 4B，SHA-256 校验通过。');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!await valid(destination)) throw new Error('已有同名文件，未覆盖。');
    console.log('已有通过校验的模型，未重复安装。');
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
