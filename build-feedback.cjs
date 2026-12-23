const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const out = path.join(__dirname, 'dist');
fs.mkdirSync(out, { recursive: true });
const branch = 'feature/silverstar-trip-hub-2027';
const feedback = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === branch;
if (feedback) {
  const rooms = JSON.parse(process.env.SILVERSTAR_FEEDBACK_ROOMS || 'null');
  // Retain the existing organizer file while moving the UI out of the environment variable.
  const legacy = gunzipSync(Buffer.from(process.env.SILVERSTAR_FEEDBACK_HTML, 'base64')).toString();
  const hash = legacy.match(/const previewKeyHash="([0-9a-f]{64})"/)?.[1];
  if (!hash || !Array.isArray(rooms) || !rooms.length || !process.env.SSPLAN_STORE_ID) throw Error('Missing preview configuration');
  // Chat apps fetch the HTML before running scripts. Use only the public cover and trip dates.
  const origin='https://whos-bringing-what-git-feature-silverstar-trip-hub-2027-prd4.vercel.app';
  const page=fs.readFileSync(path.join(__dirname,'index.html'),'utf8')
    .replace("<title>Who's Bringing What</title>", `<title>SilverStar 2027 · Trip book</title>
<meta name="robots" content="noindex, nofollow">
<meta property="og:type" content="website">
<meta property="og:title" content="SilverStar · January 28–31, 2027">
<meta property="og:description" content="Weekend plans, cars, bedrooms, packing lists and games.">
<meta property="og:image" content="${origin}/assets/silverstar-winter.jpg">
<meta property="og:image:alt" content="Winter sunset over SilverStar Mountain">`)
    .replace('__PREVIEW_KEY_HASH__',hash)
    .replace('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>','');
  fs.writeFileSync(path.join(out, 'index.html'),page);
  fs.writeFileSync(path.join(out, 'config.js'), 'window.WBW_FEEDBACK=' + JSON.stringify({ rooms, sharedPlan:true }) + ';');
} else {
  for (const file of ['index.html', 'config.js']) fs.copyFileSync(path.join(__dirname, file), path.join(out, file));
}
fs.cpSync(path.join(__dirname, 'assets'), path.join(out, 'assets'), {recursive:true});
