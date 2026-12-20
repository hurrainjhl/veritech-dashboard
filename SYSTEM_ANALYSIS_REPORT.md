# Historical system analysis report

This report contained pre-validation architecture, model capability, performance, and test claims that no longer describe the repository. It has been superseded rather than retained as current technical guidance.

Use the root [README](README.md) for the verified model inventory, agent behavior, architecture, setup, test status, and limitations. In particular:

- DistilBERT SST-2 is used for sentiment only, not threat detection.
- Unknown-binary entropy is not proof of encryption or file identity.
- The vault Random Forest is blocked until its original feature schema is recovered.
- The Llama 3.1 adapter has not completed inference because gated base weights are unavailable.
