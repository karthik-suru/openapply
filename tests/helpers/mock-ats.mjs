// A tiny mock ATS used by the apply-engine tests. It serves a multi-field
// application form (text, select, radio, checkbox, combobox, file upload),
// records real POST submissions and shows a confirmation page.
import http from "node:http";

const FORM_FIELDS = `
  <label for="first_name">First Name *</label>
  <input id="first_name" name="first_name" autocomplete="given-name" required>

  <label for="last_name">Last Name *</label>
  <input id="last_name" name="last_name" autocomplete="family-name" required>

  <label for="email">Email *</label>
  <input id="email" name="email" type="email" autocomplete="email" required>

  <label for="phone">Phone</label>
  <input id="phone" name="phone" type="tel" autocomplete="tel">

  <label for="linkedin">LinkedIn Profile</label>
  <input id="linkedin" name="linkedin" type="url">

  <label for="website">Portfolio Website</label>
  <input id="website" name="website" type="url">

  <label for="location">Current Location (City)</label>
  <input id="location" name="location">

  <label for="country">Country *</label>
  <select id="country" name="country" required>
    <option value="">Please select</option>
    <option>United States</option>
    <option>India</option>
    <option>Germany</option>
    <option>Canada</option>
  </select>

  <label for="years">Years of Experience</label>
  <input id="years" name="years" type="number" min="0" max="60">

  <label for="resume">Resume/CV *</label>
  <input id="resume" name="resume" type="file" accept=".pdf,.doc,.docx" required style="opacity:0;position:absolute;left:-9999px;width:1px;height:1px">

  <label for="cover">Cover Letter</label>
  <textarea id="cover" name="cover" rows="3"></textarea>

  <fieldset>
    <legend>Are you legally authorized to work in the United States? *</legend>
    <label><input type="radio" name="work_auth" value="Yes" required> Yes</label>
    <label><input type="radio" name="work_auth" value="No"> No</label>
  </fieldset>

  <label for="sponsor">Will you now or in the future require sponsorship? *</label>
  <select id="sponsor" name="sponsor" required>
    <option value="">Please select</option>
    <option>Yes</option>
    <option>No</option>
  </select>

  <label for="why">Why do you want to work here? *</label>
  <textarea id="why" name="why" required rows="2"></textarea>

  <div>
    <label id="lbl-source" for="source">How did you hear about us? *</label>
    <input id="source" name="source" role="combobox" aria-labelledby="lbl-source" autocomplete="off" required>
    <ul id="source-list" role="listbox" style="display:none;position:absolute;background:#fff;border:1px solid #999;list-style:none;margin:0;padding:0;width:220px">
      <li role="option" data-val="LinkedIn" style="padding:4px 8px">LinkedIn</li>
      <li role="option" data-val="Company website" style="padding:4px 8px">Company website</li>
      <li role="option" data-val="Referral" style="padding:4px 8px">Referral</li>
    </ul>
  </div>

  <label><input type="checkbox" name="privacy" value="yes" required> I agree to the privacy policy *</label>

  <label for="fav_color">What is your favorite color? *</label>
  <input id="fav_color" name="fav_color" required>
`;

const COMBOBOB_SCRIPT = `
<script>
  (function () {
    var src = document.getElementById('source');
    var list = document.getElementById('source-list');
    if (!src || !list) return;
    src.addEventListener('input', function () {
      list.style.display = 'block';
      Array.prototype.forEach.call(list.children, function (li) {
        li.style.display = li.textContent.toLowerCase().indexOf(src.value.toLowerCase()) >= 0 ? 'block' : 'none';
      });
    });
    list.addEventListener('click', function (e) {
      var li = e.target.closest('[role=option]');
      if (!li) return;
      src.value = li.getAttribute('data-val');
      list.style.display = 'none';
    });
  })();
</script>`;

const STYLE = `<style>
  body { font-family: sans-serif; max-width: 780px; margin: 24px auto; }
  label { display: block; margin-top: 10px; font-weight: 600; }
  input, select, textarea { display: block; margin: 4px 0 8px; padding: 6px; width: 420px; }
  input[type=radio], input[type=checkbox] { display: inline-block; width: auto; }
  button { padding: 8px 16px; margin-top: 12px; }
</style>`;

function formPage({ withFavColor = true, withCaptcha = false } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Apply - Mock ATS</title>${STYLE}</head><body>
  <h1>Apply for Senior Frontend Engineer</h1>
  <form method="post" action="/submit" enctype="multipart/form-data">
    ${withFavColor ? FORM_FIELDS : FORM_FIELDS.replace(/<label for="fav_color">[\s\S]*?<\/label>\s*<input id="fav_color"[^>]*>/, "")}
    ${withCaptcha ? `<div class="captcha" style="width:300px;height:70px;border:1px solid #333;padding:8px">Please verify you are human (CAPTCHA)</div>` : ""}
    <button type="submit">Submit application</button>
  </form>
  ${COMBOBOB_SCRIPT}
  </body></html>`;
}

const CONFIRM_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Application received</title></head><body>
  <h1>Thank you for applying!</h1>
  <p>Your application has been received. We will be in touch.</p>
</body></html>`;

function extractFields(raw) {
  const fields = {};
  const re = /name="([^"]+)"(?:;\s*filename="([^"]*)")?[^\r\n]*\r\n(?:Content-Type:[^\r\n]*\r\n)?\r\n/g;
  let m;
  while ((m = re.exec(raw))) {
    const name = m[1];
    const isFile = m[2] !== undefined;
    const start = re.lastIndex;
    const next = raw.indexOf("\r\n--", start);
    const value = raw.slice(start, next === -1 ? undefined : next);
    if (isFile) {
      const headerStart = raw.lastIndexOf("--", m.index);
      const contentType = /Content-Type:\s*([^\r\n]+)/.exec(raw.slice(headerStart, start))?.[1] || "";
      fields[name] = { filename: m[2], contentType, bytes: value.length, pdf: value.startsWith("%PDF") };
    } else if (!(name in fields)) {
      fields[name] = value.trim();
    }
  }
  return fields;
}

export async function startMockAts() {
  const submissions = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (code, body) => {
      res.writeHead(code, { "Content-Type": "text/html; charset=utf-8" });
      res.end(body);
    };
    if (req.method === "GET" && url.pathname === "/job") {
      return send(200, `<!doctype html><html><head><meta charset="utf-8"><title>Job</title></head><body><h1>Senior Frontend Engineer</h1><p>Great role.</p><a href="/apply">Apply for this job</a></body></html>`);
    }
    if (req.method === "GET" && url.pathname === "/apply") return send(200, formPage());
    if (req.method === "GET" && url.pathname === "/apply-clean") return send(200, formPage({ withFavColor: false }));
    if (req.method === "GET" && url.pathname === "/apply-captcha") return send(200, formPage({ withFavColor: false, withCaptcha: true }));
    if (req.method === "GET" && url.pathname === "/apply-silent") {
      return send(200, formPage({ withFavColor: false }).replace('action="/submit"', 'action="/submit-silent"'));
    }
    if (req.method === "POST" && url.pathname === "/submit-silent") {
      req.resume();
      req.on("end", () => {
        submissions.push({ silent: true, at: new Date().toISOString() });
        send(200, `<!doctype html><html><head><title>Processing</title></head><body><h1>Processing your request</h1><p>Please wait.</p></body></html>`);
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/multi") {
      return send(
        200,
        `<!doctype html><html><head><meta charset="utf-8"><title>Multi-step apply</title>${STYLE}</head><body>
        <h1>Apply (step 1 of 2)</h1>
        <form id="step1">
          <label for="m_first">First Name *</label><input id="m_first" name="first_name" required>
          <label for="m_email">Email *</label><input id="m_email" name="email" type="email" required>
          <button type="button" id="next">Next</button>
        </form>
        <form id="step2" style="display:none" method="post" action="/submit" enctype="multipart/form-data">
          <label for="m_resume">Resume/CV *</label><input id="m_resume" name="resume" type="file" required>
          <button type="submit">Submit application</button>
        </form>
        <script>
          document.getElementById('next').addEventListener('click', function () {
            if (!document.getElementById('step1').reportValidity()) return;
            document.getElementById('step1').style.display = 'none';
            document.getElementById('step2').style.display = 'block';
          });
        </script>
        </body></html>`
      );
    }
    if (req.method === "POST" && url.pathname === "/submit") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("latin1");
        submissions.push({ fields: extractFields(raw), rawLength: raw.length, at: new Date().toISOString() });
        send(200, CONFIRM_PAGE);
      });
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    submissions,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
