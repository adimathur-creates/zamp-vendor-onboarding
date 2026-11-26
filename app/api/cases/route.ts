import { loadCases } from "@/lib/cases";


/** The test cases for the "Load test case" menu: form values plus links to their specimen documents. */
export async function GET() {
  return Response.json(
    loadCases().map((c) => ({
      id: c.id, title: c.title, why: c.why, expected: c.expected, submission: c.submission,
      docs: { gst_certificate: `/specimens/${c.id}/gst_certificate.pdf`, bank_proof: `/specimens/${c.id}/bank_proof.pdf`, pan_proof: `/specimens/${c.id}/pan_proof.pdf` },
    })),
  );
}
