"""Regression checks for source boundaries and embedding completeness."""

import json
from unittest.mock import patch

import pymupdf
from tokenizers import Tokenizer, models, pre_tokenizers, processors

from app.services.document_ingestion_service import (
    ExtractedPage,
    DocumentIngestionService,
    chunk_extracted_pages,
    extract_document_pages,
)


META = dict(doc_id="safety", title="Safety guide", publisher="Test", source_url="https://example.org", topic="safety")


def tokenizer():
    from transformers import PreTrainedTokenizerFast

    backend = Tokenizer(models.WordPiece(vocab={"[UNK]": 0, "[CLS]": 1, "[SEP]": 2}))
    backend.pre_tokenizer = pre_tokenizers.Whitespace()
    backend.post_processor = processors.TemplateProcessing(single="[CLS] $A [SEP]", special_tokens=[("[CLS]", 1), ("[SEP]", 2)])
    return PreTrainedTokenizerFast(tokenizer_object=backend, unk_token="[UNK]", model_max_length=256)


def test_pdf_continuation_retains_both_page_references(tmp_path):
    path = tmp_path / "procedure.pdf"
    doc = pymupdf.open()
    for title, body in [
        ("Bleeding safety", "Apply firm direct pressure to the wound using a clean dressing."),
        (None, "Keep the pressure applied while another person calls for emergency help."),
    ]:
        page = doc.new_page()
        if title:
            page.insert_text((60, 70), title, fontsize=18, fontname="hebo")
        page.insert_text((60, 110), body, fontsize=10)
    doc.save(path)
    doc.close()
    pages, status = extract_document_pages(path, "pdf")
    assert status == "ok"
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=200, chunk_overlap=35)
    assert len(chunks) == 1
    assert chunks[0].section_title == "Bleeding safety"
    assert (chunks[0].page_number, chunks[0].page_end) == (1, 2)
    assert "Keep the pressure" in chunks[0].text


def test_overlap_never_mixes_distinct_conditions_and_heading_is_repeated():
    pages = [ExtractedPage(4, "# Heatstroke\n" + "Cool the person and seek urgent medical help. " * 30 + "\n# Cold exposure\nRemove wet clothes and keep the person warm in dry blankets.")]
    tok = tokenizer()
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=80, chunk_overlap=15, tokenizer=tok, max_sequence_length=82)
    hot = [c for c in chunks if c.section_title == "Heatstroke"]
    assert len(hot) > 1
    assert all(c.text.startswith("Heatstroke\n") for c in hot)
    assert all("wet clothes" not in c.text for c in hot)
    assert all("Cool the person" not in c.text for c in chunks if c.section_title == "Cold exposure")
    assert all(len(tok.encode(c.text, add_special_tokens=True)) <= 82 for c in chunks)
    assert all(c.token_count == len(tok.encode(c.text, add_special_tokens=False)) for c in chunks)
    assert len({c.chunk_id for c in chunks}) == len(chunks)


def test_html_heading_and_table_labels_survive_extraction(tmp_path):
    path = tmp_path / "guide.html"
    path.write_text("""<nav>Ignore menu</nav><h2>Heat illness</h2>
    <table><tr><th>Condition</th><th>Action</th></tr>
    <tr><td>Confusion in heat</td><td>Call for emergency help and cool the person</td></tr></table>
    <h2>Cold illness</h2><p>Replace wet clothing and use dry blankets to prevent further cooling.</p>""")
    pages, status = extract_document_pages(path, "html")
    assert status == "ok"
    assert "Ignore menu" not in pages[0].text
    assert "Condition: Confusion in heat; Action: Call for emergency help" in pages[0].text
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=200, chunk_overlap=35)
    assert {c.section_title for c in chunks} == {"Heat illness", "Cold illness"}
    assert all(c.page_number is None and c.page_end is None for c in chunks)


def test_repeated_text_and_short_warning_have_correct_provenance():
    pages = [ExtractedPage(1, "# Flood safety\nDo not enter floodwater."), ExtractedPage(2, "# Snakebite\nDo not cut the wound.")]
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=200, chunk_overlap=35)
    assert [(c.section_title, c.page_number) for c in chunks] == [("Flood safety", 1), ("Snakebite", 2)]


def test_ruled_pdf_table_preserves_condition_action_association(tmp_path):
    path = tmp_path / "table.pdf"
    doc = pymupdf.open()
    page = doc.new_page()
    for x in (50, 220, 550):
        page.draw_line((x, 80), (x, 200))
    for y in (80, 120, 160, 200):
        page.draw_line((50, y), (550, y))
    for y, condition, action in [
        (105, "Condition", "Action"),
        (145, "Floodwater", "Do not enter moving water; move to higher ground."),
        (185, "Earthquake", "Drop, cover and hold on until the shaking stops."),
    ]:
        page.insert_text((60, y), condition, fontsize=10)
        page.insert_text((230, y), action, fontsize=10)
    doc.save(path)
    doc.close()
    pages, status = extract_document_pages(path, "pdf")
    assert status == "ok"
    rows = pages[0].text.splitlines()
    assert any("Condition: Floodwater" in row and "Action: Do not enter moving water" in row for row in rows)
    assert any("Condition: Earthquake" in row and "Action: Drop, cover" in row for row in rows)
    assert not any("Condition: Floodwater" in row and "Action: Drop, cover" in row for row in rows)


def test_contents_rows_do_not_become_context_or_hide_later_guidance():
    toc = "\n".join(f"D.2.{i} First aid contents ................................ 90" for i in range(20))
    pages = [ExtractedPage(1, toc, tuple(toc.splitlines())), ExtractedPage(2, "# Bleeding\nKeep applying pressure and arrange medical help immediately.")]
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=200, chunk_overlap=35)
    assert len(chunks) == 1
    assert chunks[0].section_title == "Bleeding"
    assert chunks[0].page_number == 2
    assert "contents" not in chunks[0].text


def test_extraction_cache_reuses_unchanged_source_but_invalidates_edits(tmp_path):
    source = tmp_path / "guide.md"
    source.write_text("# Flood safety\nDo not cross flooded roads. Move away from fast moving water.")
    (tmp_path / "metadata.json").write_text(json.dumps({"documents": [{**META, "doc_type": "md", "local_file": "guide.md"}]}))
    service = DocumentIngestionService()
    service.ingest_knowledge_base(tmp_path)
    with patch("app.services.document_ingestion_service.extract_document_pages", wraps=extract_document_pages) as extract:
        _, chunks = service.ingest_knowledge_base(tmp_path)
        assert extract.call_count == 0
        assert "flooded roads" in chunks[0].text
        source.write_text("# Flood safety\nStay on higher ground. Follow the official evacuation instructions.")
        _, updated = service.ingest_knowledge_base(tmp_path)
        assert extract.call_count == 1
        assert "higher ground" in updated[0].text
        assert "flooded roads" not in updated[0].text


def test_generic_procedure_heading_keeps_its_parent_condition():
    pages = [ExtractedPage(1, "J.2\nSNAKE BITES\nA snake bite needs prompt medical assessment.\nJ.2.2\nWHAT DO I DO?\nKeep the person still and arrange medical transport.", ("J.2", "SNAKE BITES", "J.2.2", "WHAT DO I DO?"))]
    chunks = chunk_extracted_pages(doc_meta=META, pages=pages, chunk_size=200, chunk_overlap=35)
    procedure = next(c for c in chunks if "Keep the person still" in c.text)
    assert "SNAKE BITES" in procedure.section_title
    assert "SNAKE BITES" in procedure.text
