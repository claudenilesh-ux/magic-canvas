// One full sample lesson per style: a free preview of every layout, and the worst cases the overlap check runs on
// (every slot filled, long words, and links that jump rows and lanes).
import type { Board, StyleId } from "../src/core/board.ts";

export const SAMPLES: Record<StyleId, Board> = {
  whiteboard: { title: "How a web page loads", subtitle: "From typing a URL to pixels on screen", steps: [
    { say: "You type a web address into the browser.", add: [{ id: "browser", type: "box", at: 0, title: "Browser", sub: "Chrome, Safari, Firefox", icon: "globe" }] },
    { say: "DNS turns the name into an address.", add: [{ id: "dns", type: "box", at: 1, title: "DNS lookup", sub: "Name to IP address" }, { type: "link", from: "browser", to: "dns", label: "ask" }] },
    { say: "The server sends back the page.", add: [{ id: "server", type: "box", at: 2, title: "Web server", sub: "Sends HTML" }, { type: "link", from: "dns", to: "server", label: "connect" }] },
    { say: "The browser paints it, then caches it for next time.", add: [{ id: "paint", type: "box", at: 3, title: "Render", sub: "Layout and paint", tone: "green" }, { id: "cache", type: "box", at: 5, title: "Cache", sub: "Faster next visit", tone: "amber" }, { type: "link", from: "server", to: "paint", label: "HTML" }, { type: "link", from: "paint", to: "cache" }] },
    { say: "Remember the order.", add: [{ id: "tip", type: "note", at: 4, lines: ["Name, connect,", "download, paint"] }, { type: "footer", text: "A page load is a relay: DNS, connect, download, render." }] },
  ] },
  pipeline: { style: "pipeline", title: "How a letter travels", subtitle: "Like a relay race from pen to doorstep", labels: ["Sender path", "Delivery path"], steps: [
    { say: "Writer, post box, sorting office and truck carry the letter.", add: [{ id: "writer", type: "box", at: 0, title: "Writer", sub: "Writes the letter" }, { id: "postbox", type: "box", at: 1, title: "Post box", sub: "Holds letters" }, { id: "sorting", type: "box", at: 2, title: "Sorting office", sub: "Routes mail by postcode", tone: "amber" }, { id: "truck", type: "box", at: 3, title: "Truck", sub: "Carries mail" }] },
    { say: "Then depot, postman and door.", add: [{ id: "depot", type: "box", at: 4, title: "Depot", sub: "Regional mail hub" }, { id: "postman", type: "box", at: 5, title: "Postman", sub: "Delivers locally", tone: "green" }, { id: "door", type: "box", at: 6, title: "Door", sub: "Letter received" }, { type: "link", from: "truck", to: "depot", label: "ship" }] },
    { say: "Strengths and limits.", add: [{ id: "good", type: "list", at: 8, title: "Strengths", points: ["Cheap for everyone", "Tracked parcels"], mark: "check" }, { id: "bad", type: "list", at: 9, title: "Limits", points: ["Slow over distance", "Weather delays"], mark: "cross" }, { type: "footer", text: "Every hand-off is a stage in the pipeline." }] },
  ] },
  deepdive: { style: "deepdive", title: "Why RAG works", subtitle: "Retrieval makes answers grounded", labels: ["Without retrieval", "With retrieval"], steps: [
    { say: "Without retrieval the model guesses.", add: [{ id: "q1", type: "box", at: 0, title: "Question", sub: "What is our refund policy?" }, { id: "g", type: "box", at: 1, title: "Guess", sub: "Plausible but wrong", tone: "red" }] },
    { say: "With retrieval it reads first.", add: [{ id: "docs", type: "box", at: 2, title: "Search docs", sub: "Top matching passages" }, { id: "ans", type: "box", at: 3, title: "Answer", sub: "Quotes the policy", tone: "green" }, { type: "link", from: "q1", to: "docs", label: "same question" }] },
    { say: "Three key points.", add: [{ id: "pts", type: "list", at: 4, points: ["Fresh facts without retraining", "Answers can cite sources", "Bad search means bad answers"], mark: "roman" }] },
  ] },
  spotlight: { style: "spotlight", title: "Ocean facts", subtitle: "One big idea at a time", steps: [
    { say: "The ocean covers most of Earth.", add: [{ id: "a", type: "stat", at: 0, value: "71%", label: "of Earth is ocean", tone: "blue" }] },
    { say: "The deepest point is very deep.", add: [{ id: "b", type: "stat", at: 0, value: "11 km", label: "Mariana Trench depth", tone: "amber" }] },
    { say: "It makes much of our oxygen.", add: [{ id: "c", type: "box", at: 0, title: "Oxygen", sub: "Tiny ocean plants make about half of it", icon: "cloud" }] },
  ] },
  mindmap: { style: "mindmap", title: "Types of machine learning", subtitle: "One idea, five branches", steps: [
    { say: "Machine learning sits in the middle.", add: [{ id: "ml", type: "box", at: 0, title: "Machine learning", sub: "Learning from data" }] },
    { say: "Five ways it learns.", add: [{ id: "sup", type: "box", at: 1, title: "Supervised", sub: "Learns from labels", icon: "chart" }, { id: "uns", type: "box", at: 2, title: "Unsupervised", sub: "Finds groups", icon: "search" }, { id: "rl", type: "box", at: 3, title: "Reinforcement", sub: "Learns by reward", icon: "robot" }, { id: "semi", type: "box", at: 4, title: "Semi-supervised", sub: "A few labels", icon: "document" }] },
    { say: "And self-supervised.", add: [{ id: "self", type: "box", at: 5, title: "Self-supervised", sub: "Makes its own labels", icon: "gear" }, { type: "link", from: "sup", to: "semi", label: "mixes" }] },
  ] },
  roadmap: { style: "roadmap", title: "Learn web development", subtitle: "Eight phases, in order", steps: [
    { say: "Start with the basics.", add: [{ id: "html", type: "box", at: 0, title: "HTML", sub: "Structure of a page", icon: "document" }, { id: "css", type: "box", at: 1, title: "CSS", sub: "Layout and colour", icon: "code" }, { id: "js", type: "box", at: 2, title: "JavaScript", sub: "Make it interactive", icon: "code" }, { id: "git", type: "box", at: 3, title: "Git", sub: "Save your history", icon: "clock" }] },
    { say: "Then build real things.", add: [{ id: "react", type: "box", at: 4, title: "React", sub: "Components and state", icon: "gear" }, { id: "api", type: "box", at: 5, title: "APIs", sub: "Talk to servers", icon: "cloud" }, { id: "db", type: "box", at: 6, title: "Databases", sub: "Store data safely", icon: "database" }, { id: "ship", type: "box", at: 7, title: "Deploy", sub: "Put it online", icon: "globe" }] },
  ] },
  toolbox: { style: "toolbox", title: "Diagram tools", subtitle: "Pick the right one for the job", steps: [
    { say: "Four tools.", add: [{ id: "a", type: "box", at: 0, title: "Excalidraw", sub: "Hand-drawn whiteboard", tag: "quick sketches", icon: "document" }, { id: "b", type: "box", at: 1, title: "Mermaid", sub: "Diagrams from text", tag: "docs in git", icon: "code" }, { id: "c", type: "box", at: 2, title: "Figma", sub: "Design and prototypes", tag: "polished visuals", icon: "gear" }, { id: "d", type: "box", at: 3, title: "draw.io", sub: "Free flowcharts", tag: "big system maps", icon: "chart" }] },
  ] },
  versus: { style: "versus", title: "SQL versus NoSQL", subtitle: "Two ways to store data", labels: ["SQL", "NoSQL"], steps: [
    { say: "SQL is tables.", add: [{ id: "s1", type: "box", at: 0, title: "Tables", sub: "Rows and columns" }, { id: "s2", type: "box", at: 1, title: "Joins", sub: "Combine tables" }, { id: "s3", type: "box", at: 2, title: "Strict schema", sub: "Safe, consistent data" }] },
    { say: "NoSQL is documents.", add: [{ id: "n1", type: "box", at: 3, title: "Documents", sub: "Flexible JSON" }, { id: "n2", type: "box", at: 4, title: "Scale out", sub: "Many machines" }, { id: "n3", type: "box", at: 5, title: "Loose schema", sub: "Fast to change" }, { type: "link", from: "s1", to: "n1", label: "vs" }, { type: "footer", text: "Need joins and safety: SQL. Need scale and change: NoSQL." }] },
  ] },
  concepts: { style: "concepts", title: "AI Engineering in 9 concepts", accent: "9 concepts", subtitle: "The model is one part. The work is everything around it.", labels: ["Knowledge · what the model can draw on", "Action · what the model can do", "Reliability · whether you can trust it"], steps: [
    { say: "First, what the model knows.", add: [
      { id: "ctx", type: "box", at: 0, title: "Context engineering", sub: "what the model sees", tag: "pick / order", anim: { kind: "stack", box: "context window", chips: ["instructions", "history", "docs", "tool result"] } },
      { id: "emb", type: "box", at: 1, title: "Embeddings", sub: "meaning as numbers", tag: "vector / distance", anim: { kind: "cluster", groups: ["cat · dog", "car · bus", "pizza · taco"], probe: "puppy", near: 0 } },
      { id: "rag", type: "box", at: 2, title: "RAG", sub: "look it up, then answer", tag: "retrieve / inject", anim: { kind: "retrieve", to: "prompt", out: "answer" } }] },
    { say: "Then, what it can do.", add: [
      { id: "tool", type: "box", at: 3, title: "Tool calling", sub: "model asks, your code runs", tag: "request / result", anim: { kind: "call", from: "model", to: "your code", ask: "weather('Oslo')", done: "checked" } },
      { id: "mcp", type: "box", at: 4, title: "MCP", sub: "plug a tool in once", tag: "one protocol", anim: { kind: "hub", hub: "MCP", left: ["db", "files", "git"], right: ["IDE", "chat", "agent"] } },
      { id: "agent", type: "box", at: 5, title: "Agents", sub: "loop until done", tag: "think / act / check", anim: { kind: "loop", nodes: ["think", "act", "check"] } }] },
    { say: "Last, whether you can trust it.", add: [
      { id: "guard", type: "box", at: 6, title: "Guardrails", sub: "check what goes in and out", tag: "input / output", anim: { kind: "gate", label: "check", from: "in", to: "out" } },
      { id: "evals", type: "box", at: 7, title: "Evals", sub: "test every change", tag: "test / score", anim: { kind: "grid", tag: "prompt v13", total: 32, pass: 30, note: "2 regressions caught before ship" } },
      { id: "obs", type: "box", at: 8, title: "Observability", sub: "see every step", tag: "trace / cost", anim: { kind: "trace", rows: [{ label: "retrieve", ms: 410 }, { label: "model", ms: 860 }, { label: "tool call", ms: 240 }, { label: "model", ms: 330 }], total: "1.84s · $0.012" } }] },
    { say: "Knowledge, action and reliability.", add: [{ type: "footer", text: "knowledge · action · reliability" }] },
  ] },
  cheatsheet: { style: "cheatsheet", title: "Big-O cheat sheet", subtitle: "How time grows with input", steps: [
    { say: "Six growth rates.", add: [{ id: "a", type: "box", at: 0, title: "O(1)", sub: "Same time for any size. Array index.", icon: "clock" }, { id: "b", type: "box", at: 1, title: "O(log n)", sub: "Halves each step. Binary search.", icon: "search" }, { id: "c", type: "box", at: 2, title: "O(n)", sub: "Looks at each item once.", icon: "document" }, { id: "d", type: "box", at: 3, title: "O(n log n)", sub: "Good sorting, like merge sort.", icon: "chart" }, { id: "e", type: "box", at: 4, title: "O(n²)", sub: "Every pair. Nested loops.", icon: "gear" }, { id: "f", type: "box", at: 5, title: "O(2ⁿ)", sub: "Doubles each step. Avoid it.", icon: "lock" }] },
  ] },
};
