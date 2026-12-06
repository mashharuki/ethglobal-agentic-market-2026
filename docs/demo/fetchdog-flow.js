const find = (id) => document.getElementById(id);
const network = find("network");
const wires = find("wires");
const connections = find("connections");
const params = new URLSearchParams(location.search);
const isExport = params.get("export") === "1";
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const stepDuration = 2850;
const svgNamespace = "http://www.w3.org/2000/svg";
let route = "buy";
let index = 0;
let running = false;
let started = 0;
let elapsedBeforePause = 0;
let frameId = 0;
let segments = [];

if (isExport) document.body.classList.add("export");

function drawEdges() {
  connections.replaceChildren();
  const bounds = network.getBoundingClientRect();
  wires.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
  const locate = (id) => {
    const box = find(id).getBoundingClientRect();
    return { x: box.left - bounds.left, y: box.top - bounds.top, width: box.width, height: box.height };
  };

  segments = stories[route][index].edges.map(([from, to]) => {
    const a = locate(from);
    const b = locate(to);
    let pathData;
    if (a.x === b.x && Math.abs(a.y - b.y) > a.height + b.height) {
      // Bypass the intervening card through the gutter.
      const x = a.x + a.width;
      const lane = x + Math.min(24, parseFloat(getComputedStyle(network).columnGap) / 2);
      pathData = `M ${x} ${a.y + a.height / 2} H ${lane} V ${b.y + b.height / 2} H ${x + 3}`;
    } else if (a.x === b.x) {
      const side = a.x + a.width / 2;
      const down = b.y > a.y;
      pathData = `M ${side} ${down ? a.y + a.height : a.y} L ${side} ${down ? b.y - 3 : b.y + b.height + 3}`;
    } else {
      const right = b.x > a.x;
      const spread = Math.abs(a.x - b.x);
      const shift = spread > bounds.width / 2 ? 10 : 0;
      const ax = right ? a.x + a.width : a.x;
      const bx = right ? b.x - 3 : b.x + b.width + 3;
      const ay = a.y + a.height / 2 + (right ? -4 : 4) - shift;
      const by = b.y + b.height / 2 + (right ? -4 : 4) - shift;
      const middle = (ax + bx) / 2;
      if (shift) {
        const bend = right ? 1 : -1;
        const leftLane = ax + bend * 8;
        const rightLane = bx - bend * 7;
        const topLane = Math.min(a.y, b.y) - (right ? 4 : 8);
        pathData = `M ${ax} ${ay} H ${leftLane} V ${topLane} H ${rightLane} V ${by} H ${bx}`;
      } else {
        pathData = `M ${ax} ${ay} C ${middle} ${ay}, ${middle} ${by}, ${bx} ${by}`;
      }
    }
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", pathData);
    path.setAttribute("class", "wire");
    path.setAttribute("marker-end", "url(#arrow)");
    connections.append(path);
    const dot = document.createElementNS(svgNamespace, "circle");
    dot.setAttribute("r", "5");
    dot.setAttribute("class", "packet");
    connections.append(dot);
    return { from, to, path, dot, length: path.getTotalLength() };
  });
  movePackets(0);
}

function movePackets(progress) {
  const current = Math.min(Math.floor(progress * segments.length), segments.length - 1);
  const active = segments[current];
  const nodeIds = active ? [active.from, active.to] : (stories[route][index].nodes ?? []);
  for (const node of network.querySelectorAll(".node")) node.toggleAttribute("data-active", nodeIds.includes(node.id));
  for (const [i, segment] of segments.entries()) {
    segment.path.style.visibility = i === current ? "visible" : "hidden";
    const fraction = Math.max(0, Math.min(1, progress * segments.length - i));
    const point = segment.path.getPointAtLength(segment.length * fraction);
    segment.dot.setAttribute("cx", point.x);
    segment.dot.setAttribute("cy", point.y);
    segment.dot.style.visibility = i === current && !reduceMotion.matches && fraction > 0 && fraction < 1 ? "visible" : "hidden";
  }
}

function showStep() {
  const steps = stories[route];
  const step = steps[index];
  find("route").textContent = route === "buy" ? labels.buy : labels.skip;
  find("route").dataset.route = route;
  find("step-title").textContent = step.title;
  find("counter").textContent = `${index + 1} / ${steps.length}`;
  find("announcement").textContent = `${step.title} — ${step.data}`;
  find("previous").disabled = index === 0;
  find("next").disabled = index === steps.length - 1;
  for (const name of Object.keys(stories)) find(name).setAttribute("aria-pressed", name === route);
  drawEdges();
}

function showTranscript() {
  const list = find("transcript");
  list.replaceChildren(...stories[route].map((step) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = step.title;
    item.append(title, ` ${step.description} ${step.data}`);
    return item;
  }));
}

function pause() {
  if (running) elapsedBeforePause = Math.min(performance.now() - started, stepDuration);
  running = false;
  cancelAnimationFrame(frameId);
  find("play").textContent = elapsedBeforePause === stepDuration ? labels.replay : labels.play;
}

function goToStep(step) {
  index = step;
  elapsedBeforePause = 0;
  find("play").textContent = labels.play;
  showStep();
}

function tick(now) {
  const elapsed = now - started;
  if (elapsed >= stepDuration) {
    if (index === stories[route].length - 1) {
      movePackets(1);
      pause();
      return;
    }
    index++;
    started = now;
    showStep();
  }
  movePackets(Math.min((now - started) / stepDuration, 1));
  frameId = requestAnimationFrame(tick);
}

for (const name of Object.keys(stories)) {
  find(name).addEventListener("click", () => {
    pause();
    route = name;
    goToStep(0);
    showTranscript();
  });
}
find("previous").addEventListener("click", () => { pause(); goToStep(index - 1); });
find("next").addEventListener("click", () => { pause(); goToStep(index + 1); });
find("play").addEventListener("click", () => {
  if (running) {
    pause();
    return;
  }
  if (elapsedBeforePause === stepDuration) goToStep(0);
  running = true;
  find("play").textContent = labels.pause;
  started = performance.now() - elapsedBeforePause;
  frameId = requestAnimationFrame(tick);
});
new ResizeObserver(drawEdges).observe(network);

if (isExport) {
  // 同じ図を README 用 GIF に書き出すためのフレーム指定。
  window.renderFlowFrame = (scenario, step, progress) => {
    if (route !== scenario || index !== step) {
      route = scenario;
      index = step;
      showStep();
    }
    movePackets(progress);
  };
  window.flowLengths = Object.fromEntries(Object.entries(stories).map(([name, steps]) => [name, steps.length]));
}

showStep();
showTranscript();
