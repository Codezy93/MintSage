from evaluation.finqa.evaluate import (
    build_prompt,
    correct,
    evaluate,
    parse_answer,
    sample,
)

# Synthetic items in FinQA's format (not taken from the dataset).
ITEMS = [
    {"id": "s1", "pre_text": ["Revenue grew in 2025."], "post_text": [], "table": [["", "2024", "2025"], ["revenue", "200", "250"]],
     "qa": {"question": "What was the percentage change in revenue?", "exe_ans": 0.25}},
    {"id": "s2", "pre_text": [], "post_text": ["Costs were flat."], "table": [["", "2025"], ["costs", "80"], ["revenue", "250"]],
     "qa": {"question": "What is revenue minus costs?", "exe_ans": 170.0}},
    {"id": "s3", "pre_text": [], "post_text": [], "table": [["", "2025"], ["debt", "10"]], "qa": {"question": "Is there debt?", "exe_ans": "yes"}},
]


def test_prompt_contains_table_and_question():
    prompt = build_prompt(ITEMS[0])
    assert "revenue | 200 | 250" in prompt and "percentage change" in prompt and '"answer"' in prompt


def test_parsing_and_tolerant_scoring():
    assert parse_answer('{"answer": "1,234.5"}') == 1234.5
    assert parse_answer("The result is 42") == 42.0
    assert parse_answer('{"answer": "Yes"}') == "yes"
    assert correct(25.0, 0.25)  # percent written as a whole number
    assert correct(170.9, 170.0) and not correct(175.0, 170.0)
    assert not correct("yes", 1.0) and correct("yes", "yes")


def test_evaluate_counts_errors_as_wrong():
    answers = iter(['{"answer": 25}', '{"answer": 120}'])

    def model(prompt):
        try:
            return next(answers)
        except StopIteration:
            raise RuntimeError("refused") from None

    report = evaluate(ITEMS, model)
    assert report["items"] == 3 and report["accuracy"] == 1 / 3 and report["errors"] == 1
    assert sample(ITEMS * 10, 5, 1) == sample(ITEMS * 10, 5, 1)
