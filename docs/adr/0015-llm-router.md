# 0015. LLM calls through a provider port and a task registry

- **Status:** Proposed
- **Date:** 2026-12-27
- **Issue:** [la-gira#12](https://github.com/angelgarrido/la-gira/issues/12)

## Context

The question bank ([0007](0007-async-question-generation.md)) calls a model at several steps: reading facts from a page, writing questions, checking them, choosing quotes. Left alone, each step would pick its own client, model, budget and prompt, and changing a model or a vendor would mean editing every step. The same pipeline is meant to serve La Gira too.

## Decision

Every model call is a named task in one registry. A task's profile is data: the provider, the model, the effort, the output budget, the timeout, the prompt file and the output schema. Workers name the task and give its input; they never choose a model, a budget or a prompt. The router checks a kill switch before every call, renders the task's prompt, calls its provider and checks the answer in code against the task's schema, dropping and counting what fails.

A provider port is the only door to a model, and only its implementations name a vendor. The first one is Claude through Anthropic's API with a key held as a stage secret; another provider (Bedrock, another vendor) is a new implementation and a change to the profiles that should use it.

Prompts are versioned files in the repository. A changed prompt is a new file with the next version, and everything the bank stores records the model and the prompt that made it.

## Consequences

- Changing a model or a provider is one line in the registry and a deploy.
- A bad prompt version can be measured (dropped items per version) and its questions found and hidden.
- The kill switch stops every call at once, without a deploy.
- Model output is never trusted as is: schemas shape it, but code decides what is kept.
