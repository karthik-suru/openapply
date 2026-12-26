import type { ResumeData } from "../lib/types";
import { cx } from "../lib/format";

function dateRange(start?: string, end?: string, current?: boolean): string {
  const a = (start || "").trim();
  const b = current ? "Present" : (end || "").trim();
  if (a && b) return `${a} – ${b}`;
  return a || b || "";
}

export function ResumePreview({ data, className }: { data: ResumeData; className?: string }) {
  const c = data.contact;
  const hasName = Boolean(c.fullName || data.headline || c.email || c.phone || c.location);
  const hasAny =
    hasName ||
    data.summary ||
    data.skills.length ||
    data.experience.some((e) => e.title || e.company || e.bullets.length) ||
    data.education.some((e) => e.school || e.degree) ||
    data.projects.length ||
    data.certifications.length ||
    data.languages.length;

  const contactBits = [c.email, c.phone, c.location, c.linkedin, c.website].filter(Boolean);

  return (
    <div className={cx("resume-sheet", className)}>
      {!hasAny && (
        <div className="resume-sheet__placeholder">
          <p>Your resume preview will appear here.</p>
          <span>Start with your name, a headline and your first role — or use “Tailor to job” to create a targeted copy.</span>
        </div>
      )}
      {hasAny && (
        <>
          <header className="rs-head">
            {c.fullName && <h1 className="rs-name">{c.fullName}</h1>}
            {data.headline && <p className="rs-headline">{data.headline}</p>}
            {contactBits.length > 0 && <p className="rs-contact">{contactBits.join("  •  ")}</p>}
          </header>

          {data.summary && (
            <section className="rs-section">
              <h2 className="rs-h2">Summary</h2>
              <p className="rs-text">{data.summary}</p>
            </section>
          )}

          {data.skills.length > 0 && (
            <section className="rs-section">
              <h2 className="rs-h2">Skills</h2>
              <p className="rs-skills">{data.skills.join(" • ")}</p>
            </section>
          )}

          {data.experience.some((e) => e.title || e.company || e.bullets.length) && (
            <section className="rs-section">
              <h2 className="rs-h2">Experience</h2>
              {data.experience
                .filter((e) => e.title || e.company || e.bullets.length)
                .map((e) => (
                  <div className="rs-item" key={e.id}>
                    <div className="rs-item__top">
                      <div>
                        <div className="rs-role">
                          {e.title || "Role"}
                          {e.company ? <span className="rs-company"> · {e.company}</span> : null}
                        </div>
                        {e.location && <div className="rs-meta">{e.location}</div>}
                      </div>
                      {(e.start || e.end || e.current) && <div className="rs-dates">{dateRange(e.start, e.end, e.current)}</div>}
                    </div>
                    {e.bullets.filter(Boolean).length > 0 && (
                      <ul className="rs-bullets">
                        {e.bullets.filter(Boolean).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
            </section>
          )}

          {data.education.some((e) => e.school || e.degree) && (
            <section className="rs-section">
              <h2 className="rs-h2">Education</h2>
              {data.education
                .filter((e) => e.school || e.degree)
                .map((e) => (
                  <div className="rs-item" key={e.id}>
                    <div className="rs-item__top">
                      <div>
                        <div className="rs-role">{[e.degree, e.field].filter(Boolean).join(", ") || e.school}</div>
                        <div className="rs-company">{e.school}</div>
                      </div>
                      {(e.start || e.end) && <div className="rs-dates">{dateRange(e.start, e.end)}</div>}
                    </div>
                    {e.details && <p className="rs-text rs-detail">{e.details}</p>}
                  </div>
                ))}
            </section>
          )}

          {data.projects.length > 0 && (
            <section className="rs-section">
              <h2 className="rs-h2">Projects</h2>
              {data.projects.map((p) => (
                <div className="rs-item" key={p.id}>
                  <div className="rs-role">
                    {p.name}
                    {p.link && <span className="rs-company"> · {p.link}</span>}
                  </div>
                  {p.description && <p className="rs-text rs-detail">{p.description}</p>}
                </div>
              ))}
            </section>
          )}

          {(data.certifications.length > 0 || data.languages.length > 0) && (
            <section className="rs-section rs-section--split">
              {data.certifications.length > 0 && (
                <div>
                  <h2 className="rs-h2">Certifications</h2>
                  <p className="rs-text">{data.certifications.join(" • ")}</p>
                </div>
              )}
              {data.languages.length > 0 && (
                <div>
                  <h2 className="rs-h2">Languages</h2>
                  <p className="rs-text">{data.languages.join(" • ")}</p>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
