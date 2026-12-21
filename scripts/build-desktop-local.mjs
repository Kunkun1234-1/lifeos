import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Optional, offline build. No third-party source or model weights are fetched
// at install or launch. See apps/desktop/README.md for the tested revision.
export function buildLocalModel(out) {
  if (!process.env.LIFEOS_LLAMA_ROOT) return [];
  const root = resolve(process.env.LIFEOS_LLAMA_ROOT);
  const source = fileURLToPath(new URL('../apps/desktop/native/local', import.meta.url));
  const build = join(out, 'local-inference');
  if (process.platform !== 'darwin' || !existsSync(join(root, 'include/llama.h')) ||
      !existsSync(join(root, 'LICENSE'))) {
    throw new Error('A macOS build requires a complete llama.cpp checkout in LIFEOS_LLAMA_ROOT.');
  }
  execFileSync('cmake', [
    '-G', 'Ninja', '-S', source, '-B', build, '-DLLAMA_ROOT=' + root,
    '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_OSX_ARCHITECTURES=arm64',
    '-DCMAKE_OSX_DEPLOYMENT_TARGET=14.0',
  ], { stdio: 'inherit' });
  execFileSync('cmake', ['--build', build, '--target', 'lifeos-infer', '--parallel', '4'], { stdio: 'inherit' });
  const license = join(build, 'llama-cpp-LICENSE.txt');
  const jsonLicense = join(build, 'jsonhpp-LICENSE.txt');
  copyFileSync(join(root, 'LICENSE'), license);
  copyFileSync(join(root, 'licenses/LICENSE-jsonhpp'), jsonLicense);
  return [join(build, 'lifeos-infer'), license, jsonLicense];
}
