I tested response streaming with the Strands Agents TypeScript SDK.
Text from the story appeared in my terminal before the whole reply was ready. I logged the event names alongside it.

## Watching the stream

I gave the agent a short prompt about a brave toaster. Inside the loop I printed just the event type, so I could see where chunks of the story appeared among the events.

```ts
import { Agent } from '@strands-agents/sdk'

const agent = new Agent({ systemPrompt: 'You are a helpful assistant.' })

for await (const event of agent.stream('Tell me a story about a brave toaster.')) {
  console.log('[Event]', event.type)
}
```

## What the terminal showed

The first event in my log was beforeInvocationEvent. Then came messageAddedEvent and beforeModelCallEvent. Later, pieces of the story appeared on the same lines as the event log:

```text
 The Brave Little[Event] modelContentBlockDeltaEvent
```

The event beside that piece of text was modelContentBlockDeltaEvent. Logging every event made the order visible, though it made the story itself harder to read.
