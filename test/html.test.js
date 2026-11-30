const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
// Guard: PR #16 dropped the closing </script>; browsers never run an unterminated script, so the page hung on "Loading…".
test('index.html: every <script> is closed and the document ends cleanly', () => {
  const h = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal((h.match(/<script\b/g) || []).length, (h.match(/<\/script>/g) || []).length);
  assert.match(h.trimEnd(), /<\/script><\/body><\/html>$/);
  assert.ok(h.lastIndexOf("fetch('/api/deals')") < h.lastIndexOf('</script>'));
});
