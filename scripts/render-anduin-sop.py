"""Render the native-text sample SOP used by the local upload demo. Requires ReportLab.

The Q&A demo reads the text this layout produces: a section label, a title, an intro,
"PROCEDURE" with numbered steps, "DONE WHEN", then "WORKED EXAMPLES" whose entries
start with "Synthetic <kind>:". Keep that shape when editing.
"""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

OUTPUT = Path(__file__).resolve().parents[1] / "public/samples/anduin-subscription-sop-sample.pdf"
# Embed ReportLab's bundled Bitstream Vera so every viewer draws the font the layout was measured with.
pdfmetrics.registerFont(TTFont("Sans", "Vera.ttf"))
pdfmetrics.registerFont(TTFont("Sans-Bold", "VeraBd.ttf"))
pdfmetrics.registerFontFamily("Sans", normal="Sans", bold="Sans-Bold")
WIDTH, HEIGHT = A4
MARGIN = 50
CONTENT = WIDTH - 2 * MARGIN
INK, MUTED, BLUE, AMBER = map(HexColor, ("#162336", "#4A5A70", "#174493", "#8A5A00"))
PALE, LINE, AMBER_PALE = map(HexColor, ("#EFF4FC", "#D4DDEB", "#FFF6E0"))

PAGES = [
    (
        "Final form QA", "Verify the form before handoff",
        "Use after configuration and before client review or investor release. Run one synthetic test investor through each in-scope path on the same build.",
        [
            ("Pin the approved inputs", "Record the fund, form build, approved subscription PDF revision, and approved configuration brief. In Settings > Documents, open the underlying PDF and use Preview form to confirm the fund and version match."),
            ("Test every investor path", "Use a synthetic test investor for each in-scope type, such as individual, joint, corporation, and trust. Check visible and hidden sections, required fields, and that answers land in the right places in the generated PDF."),
            ("Test signatures and document prompts", "Complete each path. Check signer roles, signing order where specified, and signature fields. Compare the KYC/AML document prompts against the approved list for that investor type."),
            ("Record results and hand off", "If review is in scope, check signed and unsigned settings and reviewer routing against the brief. Record each path, expected and actual results, evidence, and reviewer. Hand off only after the release gate on page 3 passes."),
        ],
        "Every in-scope path passed on the same build, each defect is fixed and retested, and the evidence is in the tracker.",
        [
            "Synthetic check: Demo Fund A, build 07. The trust path shows a trustee signer field and asks for a trust certificate; the individual path shows neither. Capture both outcomes.",
            "Synthetic defect: The corporation path skips the authorized signatory field. Log expected versus actual, fix it, then retest the corporation and trust paths on the new build.",
        ],
    ),
    (
        "Conflicting source documents", "Stop when sources disagree",
        "Use when two sources give different instructions or nobody can confirm the controlling version. Never assume the newest filename is the approved one.",
        [
            ("Hold the affected form", "Mark the handoff blocked. Do not publish, invite investors, or silently pick one source. Keep the current build and continue only QA that does not depend on the disputed requirement."),
            ("Record the exact discrepancy", "Log both source titles, versions, and page or section references. Quote the two conflicting requirements and record the affected investor type, field or document prompt, expected and actual behavior, and impact."),
            ("Ask the accountable human", "Send the issue to the fund's designated approver. Route legal wording and signer authority to fund counsel, KYC/AML requirements to the compliance owner, and routing or permissions to the configuration owner. If the owner is unclear, ask the project lead to name one."),
            ("Update and retest after a decision", "Record the written decision and controlling source revision. Update the configuration and tracker, retest the affected path and a neighboring path, and record the result before requesting release again."),
        ],
        "A named owner chose the controlling source in writing and the affected paths passed again.",
        [
            "Synthetic conflict: The subscription PDF (rev C, p. 14) asks for one trustee signature; the configuration brief (v3, section 2.4) lists two. Hold the trust path and ask fund counsel to confirm in writing.",
            "Synthetic conflict: The KYC/AML checklist asks corporations for a register of directors; the brief omits it. Route it to the compliance owner and keep testing the individual and trust paths.",
        ],
    ),
    (
        "Exception handoff", "Ask a human before release",
        "Use this gate after QA and again after fixing an exception. Passing a test does not authorize a policy interpretation or a release.",
        [
            ("Escalate decision-critical exceptions", "Ask a human when an approved source is missing or ambiguous, sources disagree, or a change affects legal wording, signer authority, KYC/AML, permissions, or investor-facing behavior. Hold the affected form while the decision is open."),
            ("Send a decision-ready handoff", "Include fund and build, affected investor path, expected versus actual behavior, source versions and exact references, redacted evidence, owner, requested decision, and due date. Use one tracker item per issue."),
            ("Release only after the gate passes", "Confirm the accountable approver recorded the decision and sign-off, required paths passed QA on the same build, and no release-blocking exceptions remain. Then mark the handoff ready for the agreed next step. Sample guidance is never approval."),
        ],
        "The approver's written sign-off is on file and no release-blocking exception is open.",
        [
            "Synthetic handoff: Demo Fund A, build 07; trust path; trustee signature mismatch; subscription PDF rev C p. 14 versus brief v3 section 2.4; owner fund counsel; decision needed in 2 business days; release blocked.",
            "Synthetic release: Counsel confirms two trustee signatures in writing. Build 08 updates the trust path; trust and individual paths pass; the approver signs off and the handoff is marked ready.",
        ],
    ),
]


def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def paragraph(pdf, text, y, *, size=9.5, leading=13.5, color=INK, x=MARGIN, width=CONTENT, font="Sans"):
    p = Paragraph(esc(text), ParagraphStyle("sop", fontName=font, fontSize=size, leading=leading, textColor=color))
    _, height = p.wrap(width, HEIGHT)
    p.drawOn(pdf, x, y - height)
    return y - height


def line(pdf, text, x, y, *, font="Sans-Bold", size=10.5, color=INK):
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    pdf.drawString(x, y, text)


def render():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    pdf = Canvas(str(OUTPUT), pagesize=A4, invariant=True, pageCompression=True)
    pdf.setTitle("Subscription form QA and exception handoff (sample, not approved)")
    pdf.setAuthor("Memory Bank demo")
    pdf.setSubject("Synthetic sample SOP for review. Not approved Anduin policy.")
    for page, (section, title, intro, steps, done, examples) in enumerate(PAGES, 1):
        pdf.bookmarkPage(f"section-{page}")
        pdf.addOutlineEntry(f"{page}. {section}", f"section-{page}")
        pdf.setFillColor(BLUE)
        pdf.rect(0, HEIGHT - 8, WIDTH, 8, stroke=0, fill=1)
        line(pdf, "SUBSCRIPTION OPERATIONS  /  DEMO SOP 01", MARGIN, HEIGHT - 40, size=8, color=BLUE)
        # The status label is a filled amber pill on its own row so it survives printing and screenshots.
        label = "SAMPLE FOR REVIEW  /  NOT APPROVED ANDUIN POLICY  /  SYNTHETIC DATA"
        pill = pdf.stringWidth(label, "Sans-Bold", 7) + 20
        pdf.setFillColor(AMBER_PALE)
        pdf.roundRect(MARGIN, HEIGHT - 66, pill, 17, 8.5, stroke=0, fill=1)
        line(pdf, label, MARGIN + 10, HEIGHT - 60, size=7, color=AMBER)
        line(pdf, f"0{page}   {section.upper()}", MARGIN, HEIGHT - 100, size=9, color=BLUE)
        line(pdf, title, MARGIN, HEIGHT - 128, size=22)
        y = paragraph(pdf, intro, HEIGHT - 140, color=MUTED, size=9.5, leading=13.5)
        y -= 26
        line(pdf, "PROCEDURE", MARGIN, y, size=8.5, color=BLUE)
        for n, (heading, body) in enumerate(steps, 1):
            y -= 23
            pdf.setFillColor(PALE)
            pdf.roundRect(MARGIN, y - 5, 22, 18, 4, stroke=0, fill=1)
            line(pdf, str(n), MARGIN + 8, y + 0.5, size=10, color=BLUE)
            line(pdf, heading, MARGIN + 34, y, size=10.5)
            y = paragraph(pdf, body, y - 7, x=MARGIN + 34, width=CONTENT - 34)
        y -= 22
        line(pdf, "DONE WHEN", MARGIN, y, size=8.5, color=BLUE)
        y = paragraph(pdf, done, y - 6, x=MARGIN, width=CONTENT, font="Sans-Bold", size=9.5, leading=13.5)
        y -= 18
        box_top = y
        heights = [Paragraph(esc(text), ParagraphStyle("m", fontName="Sans", fontSize=8.8, leading=12.5)).wrap(CONTENT - 26, HEIGHT)[1] for text in examples]
        box_height = 30 + sum(heights) + 10 * (len(examples) - 1) + 12
        pdf.setFillColor(PALE)
        pdf.roundRect(MARGIN, box_top - box_height, CONTENT, box_height, 6, stroke=0, fill=1)
        line(pdf, "WORKED EXAMPLES", MARGIN + 13, box_top - 18, size=8.5, color=BLUE)
        y = box_top - 26
        for text in examples:
            y = paragraph(pdf, text, y, x=MARGIN + 13, width=CONTENT - 26, size=8.8, leading=12.5) - 10
        y = box_top - box_height
        if page == 1:
            line(pdf, "PUBLIC ANDUIN HELP CENTER REFERENCES", MARGIN, 128, size=7.5, color=BLUE)
            for index, slug in enumerate(("document-settings", "onboarding-validation-steps", "learn-about-the-subscription-statuses-in-fund-subscription")):
                line(pdf, f"support.anduintransact.com/a/{slug}", MARGIN, 115 - 11 * index, font="Sans", size=7.5, color=MUTED)
            line(pdf, "Pages 2 and 3 are proposed demo procedures for the team to review. All names and examples are synthetic.", MARGIN, 76, font="Sans", size=7.5, color=MUTED)
            assert y > 140, f"Page {page} content overlaps references ({y:.0f})"
        else:
            assert y > 70, f"Page {page} content overlaps footer ({y:.0f})"
        pdf.setStrokeColor(LINE)
        pdf.line(MARGIN, 57, WIDTH - MARGIN, 57)
        line(pdf, "DEMO SOP 01  /  REV 0.2  /  SAMPLE, NOT APPROVED", MARGIN, 41, size=7.5, color=MUTED)
        pdf.setFont("Sans-Bold", 7.5)
        pdf.setFillColor(MUTED)
        pdf.drawRightString(WIDTH - MARGIN, 41, f"Page {page} of {len(PAGES)}")
        pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    render()
