const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, promises: fs } = require('node:fs');
const path = require('node:path');

const modelId = 'qwen3-4b-instruct-2507';
const fileName = 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf';
const size = 2497281120;
const sha256 = '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597';
const url = 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/' + fileName;

function formatPrompt(messages) {
  // User content must not open a new ChatML role or inject special tokens.
  return messages.map(({role, content}) => {
    const text = content.replaceAll('<|', '＜|').replaceAll('|>', '|＞');
    return '<|im_start|>' + role + '\n' + text + '<|im_end|>\n';
  }).join('') + '<|im_start|>assistant\n';
}

function createLocalModel(resources, userData) {
  const binary = path.join(resources, 'lifeos-infer');
  const model = path.join(userData, 'models', fileName);
  let verified;
  async function inspect() {
    const [worker, weights] = await Promise.all([fs.lstat(binary), fs.lstat(model)]);
    if (!worker.isFile() || !weights.isFile() || weights.size !== size) return null;
    return [weights.dev, weights.ino, weights.mtimeMs, weights.ctimeMs].join(':');
  }
  async function available() {
    try { return !!await inspect(); } catch { return false; }
  }
  async function verify(signal) {
    const stamp = await inspect();
    if (!stamp) return false;
    if (stamp === verified) return true;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(model, { signal, highWaterMark: 1024 * 1024 })) hash.update(chunk);
    if (signal.aborted || hash.digest('hex') !== sha256 || await inspect() !== stamp) return false;
    verified = stamp;
    return true;
  }

  async function complete(body, signal) {
    if (!await verify(signal)) return { error: '本机模型校验未通过，请重新安装模型文件。' };
    // Never start a server, invoke a shell or place prompts in arguments.
    // Limit environment inheritance and deliver only this one prompt on stdin.
    const input = formatPrompt(body.messages);
    return new Promise(resolve => {
      const args = [model, String(body.max_tokens), body.response_format ? 'json' : 'text'];
      const child = execFile(binary, args, {
        env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PATH: '/usr/bin:/bin' },
        signal, encoding: 'utf8', maxBuffer: 128 * 1024, timeout: 120000,
      }, (error, stdout) => {
        if (error?.code === 12 || error?.code === 13) {
          resolve({ error: '内容超出本机模型的处理范围，请缩短问题、分段阅读或新建对话。' });
        } else if (error || !stdout?.trim()) {
          resolve({ error: '本机模型运行失败，请检查可用内存后重试。' });
        } else resolve({ content: stdout.trim() });
      });
      child.stdin.on('error', () => {}); // An early worker exit is reported by execFile.
      child.stdin.end(input);
    });
  }
  return { available, complete };
}

module.exports = { modelId, fileName, size, sha256, url, formatPrompt, createLocalModel };
