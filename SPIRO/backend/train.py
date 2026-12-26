"""Train the model.  python backend/train.py [players.csv]

A CSV of real players needs the feature columns in app/ml.py plus a 'tier' column
(Developing / Promising / Advanced / Elite) assigned by a coach or selector.
"""
import sys

import pandas as pd

from app import ml

frame = pd.read_csv(sys.argv[1]) if len(sys.argv) > 1 else ml.simulated_dataset()
bundle = ml.train(frame, source=sys.argv[1] if len(sys.argv) > 1 else "simulated")
ml.save(bundle)
for name, entry in bundle["models"].items():
    print(f"{name}: {entry['name']}  cv={entry['cv_accuracy']}  test={entry['test_accuracy']}")
