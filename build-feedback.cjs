const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const out = path.join(__dirname, 'dist');
fs.mkdirSync(out, { recursive: true });
const branch = 'feature/silverstar-trip-hub-2027';
const feedback = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === branch;

if (feedback) {
  const source = process.env.SILVERSTAR_FEEDBACK_HTML;
  const rooms = JSON.parse(process.env.SILVERSTAR_FEEDBACK_ROOMS || 'null');
  if (!source || !Array.isArray(rooms) || !rooms.length) throw Error('Feedback preview is missing its branch configuration');
  fs.writeFileSync(path.join(out, 'index.html'), gunzipSync(Buffer.from(source, 'base64')));
  fs.writeFileSync(path.join(out, 'config.js'), 'window.WBW_FEEDBACK=' + JSON.stringify({ rooms }) + ';');
  fs.cpSync(path.join(__dirname, 'assets'), path.join(out, 'assets'), { recursive: true });
} else {
  for (const file of ['index.html', 'config.js']) fs.copyFileSync(path.join(__dirname, file), path.join(out, file));
}
