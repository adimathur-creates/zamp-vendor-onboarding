// "How it works": the page someone opening the link cold reads first.
// The test report on this page is computed live from the real rules every time it loads.

import { loadCases, loadReference } from "@/lib/cases";
import { evaluate } from "@/lib/decide";
import { RULES_VERSION, NAME_MATCH, MIN_EXTRACTION_CONFIDENCE } from "@/lib/config";
import { pickReader } from "@/lib/extract";
import { Card, StatusBadge } from "@/components/ui";

export const dynamic = "force-dynamic";

const RULES: [string, string, string][] = [
  ["C01", "All required fields filled in", "Vendor fixes"],
  ["C02", "All 3 documents present, each in the right slot", "Vendor fixes"],
  ["C03", `Every document read with ≥ ${MIN_EXTRACTION_CONFIDENCE * 100}% confidence`, "Vendor re-uploads"],
  ["C04", "PAN format", "Vendor fixes"],
  ["C05", "GSTIN format and its check digit", "Vendor fixes (usually a typo)"],
  ["C06", "IFSC format", "Vendor fixes"],
  ["C07", "PAN inside the GSTIN = PAN entered", "Vendor fixes"],
  ["C08", "GSTIN state code = address state", "Vendor clarifies (may be legitimate)"],
  ["C09", "PAN's 4th letter fits the entity type", "Vendor fixes"],
  ["C10", "Form values = values read from documents", "Vendor fixes"],
  ["C11", "Bank account holder vs legal name, entity-aware", "Pass / review / vendor"],
  ["C12", "GSTIN active in registry, name matches", "Cancelled → reject; not found → review"],
  ["C13", "Bank account or PAN already used by another vendor", "Review"],
  ["C14", "Watchlist name screen; blocked-PAN list", "Name hit → review; blocked PAN → reject"],
  ["C15", "No text in any document addressed to an AI or reviewer (scans a separate word-for-word copy)", "Review"],
];

export default function About() {
  const model = pickReader()?.model ?? "an AI vision model";
  const ref = loadReference();
  const report = loadCases().map((c) => ({ c, d: evaluate({ submission: c.submission, extraction: c.extraction, ref }) }));
  const passed = report.filter((r) => r.d.status === r.c.expected).length;

  return (
    <div className="mx-auto max-w-3xl space-y-8 text-sm leading-relaxed text-zinc-700">
      <section>
        <h1 className="text-2xl font-semibold text-zinc-900">AI reads. Rules decide.</h1>
        <p className="mt-2">
          A mid-size Indian company onboards 30–60 new vendors a quarter. Each one needs its GST, PAN and bank details checked
          before it can be paid, and a bad vendor means paying a fraudster. This process does that checking end to end and only
          asks a person when it should.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li><b>AI does two jobs only:</b> reads each document (type, fields, confidence) with {model}. Vendor emails are templates a person sends.</li>
          <li><b>15 written rules make every decision.</b> Same input, same answer, and every outcome traces to a rule.</li>
          <li><b>The model never sees the form, the rules or the decision,</b> so text inside a document can&apos;t talk it into approving anything.</li>
          <li><b>Unclear means ask, never guess.</b> A blurry scan goes back to the vendor; a judgment call goes to a person.</li>
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-900">Four outcomes, each with an owner</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {([
            ["approved", "Every check passed. Straight through."],
            ["pending_vendor", "Something the vendor can fix. The email lists exactly what."],
            ["pending_review", "Unclear or risky. A person decides with the evidence. The vendor gets a neutral message."],
            ["rejected", "Only two things: GSTIN cancelled in the registry, or PAN on the blocked list. Facts, not judgments."],
          ] as const).map(([s, t]) => (
            <Card key={s} className="p-3"><StatusBadge status={s} /><p className="mt-1.5 text-xs">{t}</p></Card>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">When several checks flag, the most severe wins: rejected, then review, then vendor.</p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-900">The 15 rules (v{RULES_VERSION})</h2>
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-zinc-500"><tr><th className="py-1 font-normal">ID</th><th className="font-normal">Check</th><th className="font-normal">If it fails</th></tr></thead>
          <tbody>{RULES.map(([id, what, then]) => <tr key={id} className="border-t border-zinc-100"><td className="py-1.5 pr-3 font-mono">{id}</td><td className="pr-3">{what}</td><td className="text-zinc-500">{then}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">
          Name matching cleans both names first (&quot;PVT. LTD.&quot; = &quot;Private Limited&quot;), then scores 0–100: ≥ {NAME_MATCH.pass} pass, {NAME_MATCH.review}–{NAME_MATCH.pass - 1} review.
          A person&apos;s name on a company&apos;s account goes to review; on a sole proprietor&apos;s account it&apos;s normal. Thresholds are assumptions a customer would tune on their own data.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-900">Test report: {passed}/{report.length} cases match</h2>
        <p className="text-xs text-zinc-500">Computed live from the rules each time this page loads.</p>
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-zinc-500"><tr><th className="py-1 font-normal">Case</th><th className="font-normal">Expected</th><th className="font-normal">Got</th></tr></thead>
          <tbody>
            {report.map(({ c, d }) => (
              <tr key={c.id} className="border-t border-zinc-100 align-top">
                <td className="py-2 pr-3"><span className="font-medium text-zinc-900">{c.title}</span><br /><span className="text-zinc-500">{c.why}</span></td>
                <td className="py-2 pr-3"><StatusBadge status={c.expected} /></td>
                <td className="py-2">{d.status === c.expected ? "✓ " : "✗ "}<StatusBadge status={d.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">Also tested: text hidden in a document can&apos;t approve a vendor; 200 random garbage inputs never crash and never approve; model timeouts and malformed answers become &quot;unreadable&quot;.</p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-900">Rolling it out at a real customer</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li><b>Shadow mode.</b> Runs beside the procurement team on live submissions. Nothing is sent; its decisions are compared with theirs.</li>
          <li><b>Assisted.</b> Clean cases are approved automatically; people handle every pending case with the evidence in front of them.</li>
          <li><b>Autonomous on low risk,</b> with spot checks. Move up a stage only when reviewers overrule the system less often than a target agreed with the customer.</li>
        </ol>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-900">What&apos;s simulated, and what it would connect to</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>GST registry ({ref.gstRegistry.length} records) → the GST portal API. Uploading your own vendor&apos;s documents works, but their GSTIN won&apos;t be in this demo registry, so the run ends in &quot;Pending · review&quot; with that reason shown. That is the intended behaviour: an unverified GSTIN goes to a person.</li>
          <li>Vendor master ({ref.vendorMaster.length} vendors) → the customer&apos;s ERP.</li>
          <li>Watchlist and blocked list → a sanctions screening API and the customer&apos;s own offboarding list.</li>
          <li>Bank details → a penny-drop account verification check.</li>
          <li>Emails are drafted, never sent automatically.</li>
          <li>Document reading uses Gemini&apos;s free tier, which Google may use to improve its products. Fine for fictional test data; a real customer would use a paid tier where it doesn&apos;t.</li>
        </ul>
        <p className="mt-2 text-xs text-zinc-500">All companies, PANs, GSTINs, accounts and documents here are fictional test data.</p>
      </section>
    </div>
  );
}
