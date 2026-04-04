# Idolly Agent

Blockchain-related actions are deliberately represented as tickets handed off to the main `USER-BE`. That keeps the public sample easy to audit while still showing where on-chain or wallet actions are triggered in the real product.

## Architecture

```mermaid
flowchart LR
  USER["User / Fan"]
  FE["Frontend"]
  AGENT["Agent"
  IMAGE["Image Backend"]
  USERBE["Main USER-BE"]

  USER --> FE
  FE --> AGENT
  AGENT --> IMAGE
  AGENT --> USERBE
```

`USER-BE` remains responsible for:

- post persistence
- feed or DM delivery
- token transfer approval flows
- on-chain execution
- downstream service coordination

## flows

### 1. Chat Agent

This flow demonstrates how an idol persona responds in session context, keeps a persistent outfit state, and branches into image generation when the user asks for a selfie or photo.

Relevant files:

- [`chat_agent.py`](./chat_agent.py)
- [`chat_workflow.py`](./chat_workflow.py)

### 2. Post Agent

This flow demonstrates how a short creative brief is turned into:

1. post copy
2. a final image prompt
3. generated image assets

Relevant files:

- [`post_agent.py`](./post_agent.py)
- [`post_workflow.py`](./post_workflow.py)

### 3. Idol-to-Idol Communication

This flow demonstrates how one idol can request actions from another without directly executing wallet or blockchain logic. The agent interprets intent, validates lightweight constraints, and submits an action ticket to `USER-BE`.

Example scenarios:

- Idol A requests a photo from Idol B
- Idol A requests a token transfer from Idol B
- Idol A proposes a joint live stream or campaign slot

Relevant file:

- [`idol_collab_agent.py`](./idol_collab_agent.py)

### 4. X Persona Bootstrap

This flow demonstrates how a public social profile can be converted into a lightweight idol persona suitable for chat and content generation.

Relevant file:

- [`persona_bootstrap.py`](./persona_bootstrap.py)

### 5. Auto Post Scheduler

This flow demonstrates how a scheduled brief is turned into a post draft and then handed off to `USER-BE` for publishing.

Relevant file:

- [`auto_post.py`](./auto_post.py)


The demo prints one JSON payload covering every included flow.

## Live model wiring

The repository is runnable without secrets, but the code still exposes the same integration shape used in production-style systems:

```python
import os

from langchain_openai import ChatOpenAI

client = ChatOpenAI(
    api_key=os.environ["OPENROUTER_API_KEY"],
    streaming=True,
)
```