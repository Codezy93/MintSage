export PYTHONPATH := backend:$(PYTHONPATH)
PYTHON ?= python
.PHONY: train eval
train:
	$(PYTHON) -m forecasting.evaluation train

eval: build/forecasting/selection.json
	$(PYTHON) -m forecasting.evaluation eval

build/forecasting/selection.json: backend/forecasting/evaluation.yaml backend/forecasting/evaluation.py backend/forecasting/baselines.py
	$(MAKE) train
