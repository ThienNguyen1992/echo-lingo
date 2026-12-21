#!/usr/bin/env node
// T035 (feature 009, T042): chỉ in hướng dẫn tạo các file mẫu giọng `.ogg` vào
// `apps/web/public/voices/` bằng speech-svc đang chạy; không tự ghi file vào repo.

const SPEECH_URL = process.env.SPEECH_SVC_URL ?? 'http://localhost:8001';

const SAMPLES = [
  {
    id: 'bf_emma',
    text: 'Hello, I am Emma. Let us practise English together.',
  },
  {
    id: 'bm_george',
    text: 'Hello, I am George. Let us practise English together.',
  },
];

console.log('# Hướng dẫn tạo 2 file mẫu giọng Anh–Anh vào apps/web/public/voices/ (không commit)');
console.log('# Đảm bảo speech-svc đang chạy với TTS_ENGINE=kokoro tại:', SPEECH_URL);
console.log('');
console.log('New-Item -ItemType Directory -Force apps/web/public/voices | Out-Null');
for (const { id, text } of SAMPLES) {
  const payload = JSON.stringify({ text, voice: id, speed: 'normal' }).replace(/'/g, "''");
  console.log(
    `Invoke-WebRequest -Method Post -Uri '${SPEECH_URL}/tts' -ContentType 'application/json' -Body '${payload}' -OutFile 'apps/web/public/voices/${id}.ogg'`,
  );
}
console.log('');
console.log('# Nếu dùng curl (Git Bash / WSL):');
for (const { id, text } of SAMPLES) {
  const payload = JSON.stringify({ text, voice: id, speed: 'normal' });
  console.log(
    `curl -fsS -X POST '${SPEECH_URL}/tts' -H 'content-type: application/json' -d '${payload}' -o 'apps/web/public/voices/${id}.ogg'`,
  );
}
