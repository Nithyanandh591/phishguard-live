# URL model (first version, 14 Dec 2026)
- Model: XGBoost, 20 URL features, contract v1
- Data: OpenPhish and Phishing.Database (phishing); links crawled from Tranco sites (legitimate)
- Rows: 15,986 train, 3,533 validation
- Training: all URLs set to https, to stop the model using the scheme as a shortcut
- Validation: 68.2% recall at 1% false positives, threshold 0.913
- Test set: not yet evaluated
- Limits: below the 90% recall target; phishing list may be months old; classes were collected differently
