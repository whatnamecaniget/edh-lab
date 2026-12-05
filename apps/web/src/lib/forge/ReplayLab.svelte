<script lang="ts">
import type { Replay } from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import ReplaySeat from "./ReplaySeat.svelte";
import {
  atEnd,
  decodeReplayBytes,
  endReasonText,
  fetchReplay,
  frameDelayMs,
  imageIndex,
  imageOf,
  initPlayback,
  isGameId,
  MAX_REPLAY_BYTES,
  type Playback,
  pause,
  ReplayError,
  SPEEDS,
  type Speed,
  seatStatus,
  seek,
  setSpeed,
  step,
  tick,
  toggle,
  turnStart,
} from "./replay";

const LOG_LINES = 8;

type Load =
  | { status: "empty" }
  | { status: "loading"; what: string }
  | { status: "error"; message: string }
  | { status: "ready"; replay: Replay; source: string };

let load = $state.raw<Load>({ status: "empty" });
let pb = $state<Playback>(initPlayback(1));
let reduced = $state(false);
let jump = $state<string | number>("");
let jumpError = $state("");
let dragging = $state(false);
let ready = $state(false);

const replay = $derived(load.status === "ready" ? load.replay : null);
const frame = $derived(replay?.frames[pb.index]);
const images = $derived(imageIndex(cardData.status === "ready" ? cardData.cards : []));
const speedOptions = SPEEDS.map((s) => ({ value: String(s), label: `${s}x` }));
const log = $derived(
  replay ? replay.frames.slice(Math.max(0, pb.index - LOG_LINES + 1), pb.index + 1).reverse() : [],
);
const over = $derived(replay !== null && atEnd(pb));

function open(r: Replay, source: string): void {
  load = { status: "ready", replay: r, source };
  pb = initPlayback(r.frames.length, pb.speed);
  jump = "";
  jumpError = "";
}

async function fromBytes(bytes: Uint8Array, source: string): Promise<void> {
  try {
    open(await decodeReplayBytes(bytes), source);
  } catch (e) {
    load = {
      status: "error",
      message: e instanceof ReplayError ? e.message : "This file could not be read.",
    };
  }
}

async function fromFile(file: File | undefined): Promise<void> {
  if (!file) return;
  if (file.size > MAX_REPLAY_BYTES) {
    load = { status: "error", message: "This file is too large to be a replay." };
    return;
  }
  load = { status: "loading", what: file.name };
  await fromBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

async function fromId(id: string): Promise<void> {
  if (!isGameId(id)) {
    load = { status: "error", message: "That is not a valid game id." };
    return;
  }
  load = { status: "loading", what: id };
  try {
    open(await fetchReplay(base, id), id);
  } catch (e) {
    load = { status: "error", message: e instanceof ReplayError ? e.message : "Could not load the replay." };
  }
}

onMount(() => {
  ready = true;
  void cardData.load();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const sync = (): void => {
    reduced = media.matches;
    if (reduced) pb = pause(pb);
  };
  sync();
  media.addEventListener("change", sync);
  const id = new URLSearchParams(location.search).get("id");
  if (id) void fromId(id);
  return () => media.removeEventListener("change", sync);
});

// One timer per frame while playing; speed and position changes restart it.
$effect(() => {
  if (!pb.playing) return;
  const t = setTimeout(() => {
    pb = tick(pb);
  }, frameDelayMs(pb.speed));
  return () => clearTimeout(t);
});

const to = (i: number): void => {
  pb = seek(pb, i);
};
const goTurn = (e: SubmitEvent): void => {
  e.preventDefault();
  if (!replay) return;
  const n = Number(jump);
  if (jump === "" || !Number.isInteger(n) || n < 1 || n > replay.turns) {
    jumpError = `Enter a turn from 1 to ${replay.turns}.`;
    return;
  }
  jumpError = "";
  pb = { ...seek(pb, turnStart(replay.frames, n)), playing: false };
};

function onKey(e: KeyboardEvent): void {
  if (!replay || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof HTMLElement) {
    const tag = t.tagName;
    const range = t instanceof HTMLInputElement && t.type === "range";
    // Form controls and links keep their own keys; the scrub bar keeps its arrows, home and end.
    if (tag === "TEXTAREA" || tag === "SELECT" || tag === "A" || tag === "SUMMARY") return;
    if (tag === "INPUT" && !range) return;
    if (range && e.key !== " ") return;
    if (tag === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
  }
  switch (e.key) {
    case " ":
      pb = toggle(pb, reduced);
      break;
    case "ArrowRight":
      pb = step(pb, 1);
      break;
    case "ArrowLeft":
      pb = step(pb, -1);
      break;
    case "Home":
      pb = { ...seek(pb, 0), playing: false };
      break;
    case "End":
      pb = seek(pb, pb.last);
      break;
    default:
      return;
  }
  e.preventDefault();
}

function onDrop(e: DragEvent): void {
  e.preventDefault();
  dragging = false;
  void fromFile(e.dataTransfer?.files[0]);
}

const winnerName = $derived(
  replay && replay.winner !== null ? (replay.seats[replay.winner] ?? `Seat ${replay.winner + 1}`) : null,
);
</script>

<svelte:window onkeydown={onKey} />

<div class="lab" data-testid="replay-lab" data-ready={ready}>
	<Panel
		as="section"
		aria-labelledby="open-h"
		class="open{dragging ? ' drag' : ''}"
		data-testid="replay-open"
		ondragover={(e: DragEvent) => { e.preventDefault(); dragging = true; }}
		ondragleave={() => (dragging = false)}
		ondrop={onDrop}
	>
		<h2 id="open-h">{replay ? "Open another replay" : "Open a replay"}</h2>
		<p class="sub">Replays of nightly Forge games are kept as small files. Open one from the matchups page, or drop a replay file here.</p>
		<div class="pick">
			<label class="file">
				<span class="btnlike">Choose a replay file</span>
				<input
					type="file"
					accept=".gz,.json,application/json,application/gzip"
					data-testid="replay-file"
					onchange={(e) => {
						const input = e.currentTarget;
						void fromFile(input.files?.[0]);
						input.value = "";
					}}
				/>
			</label>
			<Button href="{base}/lab/matchups/" variant="ghost" size="sm">Back to matchups</Button>
		</div>
	</Panel>

	{#if load.status === "loading"}
		<Panel as="section" aria-label="Loading replay" data-testid="replay-loading">
			<p class="sub" role="status">Loading {load.what}…</p>
			<div class="skel"><Skeleton height="1.6rem" width="40%" /><Skeleton height="8rem" /></div>
		</Panel>
	{:else if load.status === "error"}
		<div data-testid="replay-error">
			<Banner tone="error" title="Could not open the replay">{load.message}</Banner>
		</div>
	{:else if load.status === "empty"}
		<Panel as="section" aria-labelledby="none-h" data-testid="replay-empty">
			<h2 id="none-h">No replay open</h2>
			<p class="sub">Pick a replay file above, or follow a game link from the matchups page. The game plays back with life totals, boards and a log.</p>
		</Panel>
	{:else if replay && frame}
		<section class="viewer" aria-labelledby="game-h" data-testid="replay-viewer">
			<div class="head">
				<h2 id="game-h">{load.status === "ready" ? load.source : "Replay"}</h2>
				<p class="meta">{replay.seats.length} players, {replay.turns} turns, {replay.frames.length} steps.</p>
			</div>

			<Panel as="section" aria-label="Playback" class="transport">
				<div class="now" data-testid="frame-info" aria-live="off">
					<span class="turn">Turn {frame.turn}</span>
					<span class="sep" aria-hidden="true">·</span>
					<span>{replay.seats[frame.seat] ?? `Seat ${frame.seat + 1}`}</span>
					{#if frame.phase}<span class="sep" aria-hidden="true">·</span><span>{frame.phase}</span>{/if}
					<span class="conf" data-testid="confidence">
						{#if frame.boardConfidence === "estimated"}<Chip tone="warn">Estimated board</Chip>{:else}<Chip>Board from log</Chip>{/if}
					</span>
				</div>
				<div class="scrub">
					<label for="scrub">Position</label>
					<input
						id="scrub"
						type="range"
						min="0"
						max={pb.last}
						step="1"
						value={pb.index}
						aria-valuetext="Step {pb.index + 1} of {pb.last + 1}, turn {frame.turn}"
						data-testid="scrub"
						oninput={(e) => to(Number(e.currentTarget.value))}
					/>
					<span class="pos" data-testid="position">{pb.index + 1} / {pb.last + 1}</span>
				</div>
				<div class="buttons">
					<Button size="sm" onclick={() => (pb = { ...seek(pb, 0), playing: false })}>Start</Button>
					<Button size="sm" onclick={() => (pb = step(pb, -1))} disabled={pb.index === 0}>Step back</Button>
					<Button size="sm" variant="primary" onclick={() => (pb = toggle(pb, reduced))} disabled={reduced}>{pb.playing ? "Pause" : over ? "Replay" : "Play"}</Button>
					<Button size="sm" onclick={() => (pb = step(pb, 1))} disabled={over}>Step forward</Button>
					<Button size="sm" onclick={() => (pb = seek(pb, pb.last))} disabled={over}>End</Button>
				</div>
				<div class="opts">
					<Field
						label="Speed"
						kind="select"
						bind:value={() => String(pb.speed), (v) => (pb = setSpeed(pb, Number(v) as Speed))}
						options={speedOptions}
						hint={reduced ? "Autoplay is off because your device asks for less motion." : "Speed of autoplay."}
					/>
					<form class="jump" onsubmit={goTurn}>
						<Field label="Jump to turn" kind="number" bind:value={jump} error={jumpError} hint={`1 to ${replay.turns}`} />
						<Button size="sm" type="submit">Go</Button>
					</form>
				</div>
				<p class="keys">Keys: space plays or pauses, left and right arrows step, home and end jump to the start and end.</p>
			</Panel>

			{#if over}
				<div data-testid="result">
					<Banner tone="success" title="Game over">
						{#if winnerName}{winnerName} won on turn {replay.turns}, by {endReasonText(replay.endReason)}.{:else}No winner after {replay.turns} turns ({endReasonText(replay.endReason)}).{/if}
					</Banner>
				</div>
			{/if}

			<div class="seats">
				{#each replay.seats as deck, i (i)}
					<ReplaySeat
						index={i}
						{deck}
						commanders={replay.commanders[i] ?? []}
						art={imageOf(images, replay.commanders[i]?.[0] ?? "")}
						life={frame.life[i] ?? 0}
						graveyard={frame.graveyard[i] ?? 0}
						exile={frame.exile[i] ?? 0}
						casts={frame.commanderCasts[i] ?? 0}
						battlefield={frame.battlefield[i] ?? []}
						status={seatStatus(replay, frame, i)}
						acting={frame.seat === i}
					/>
				{/each}
			</div>

			<Panel as="section" aria-labelledby="log-h">
				<h3 id="log-h">Game log</h3>
				<ol class="log" data-testid="log">
					{#each log as f (f.i)}
						<li class:cur={f.i === pb.index}>
							<span class="t">T{f.turn}</span>
							<span class="txt">{f.text}</span>
						</li>
					{/each}
				</ol>
			</Panel>

			<details class="help">
				<summary>How to read this</summary>
				<p>The boards are rebuilt from the game log, which does not print the board, so they are a best-effort picture. Life totals follow the log exactly. Counters, attachments and token types are not tracked, and an eliminated player's board is cleared.</p>
				<p>"Estimated board" means the last change to the boards was inferred, for example who controlled a spell. "Exiled" counts only cards exiled from the battlefield; tokens and commanders are not counted, so it is not the size of the exile zone.</p>
			</details>
		</section>
	{/if}
</div>

<style>
	.lab { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-2); font-size: var(--text-xl); font-family: var(--font-display); overflow-wrap: anywhere; }
	h3 { margin: 0 0 var(--space-3); font-size: var(--text-lg); font-family: var(--font-display); }
	.sub { margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--muted); }
	.meta { margin: 0; font-size: var(--text-sm); color: var(--muted); }
	.skel { display: grid; gap: var(--space-3); }
	:global(.open.drag) { border-color: var(--accent); background: var(--surface-2); }
	.pick { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; }
	.file { position: relative; display: inline-flex; }
	.file input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
	.file:focus-within .btnlike { outline: 2px solid var(--accent); outline-offset: 2px; }
	.btnlike { display: inline-flex; align-items: center; min-height: 2.5rem; padding: 0 1rem; border-radius: var(--radius-md); font-weight: 620; font-size: var(--text-sm); border: 1px solid var(--line-strong); background: var(--surface); }
	.file:hover .btnlike { border-color: var(--accent); background: var(--surface-3); }
	.viewer { display: grid; gap: var(--space-5); }
	.head { display: grid; gap: 0.2rem; }
	.head h2 { margin: 0; }
	:global(.transport) { display: grid; gap: var(--space-4); }
	.now { display: flex; flex-wrap: wrap; gap: 0.4rem 0.6rem; align-items: center; font-size: var(--text-sm); }
	.turn { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; }
	.sep { color: var(--muted); }
	.conf { margin-left: auto; }
	.scrub { display: grid; grid-template-columns: auto 1fr auto; gap: var(--space-3); align-items: center; }
	.scrub label { font-size: var(--text-sm); font-weight: 600; }
	.scrub input { width: 100%; min-height: 2.5rem; accent-color: var(--accent); }
	.pos { font-size: var(--text-sm); color: var(--muted); font-variant-numeric: tabular-nums; }
	.buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	.opts { display: grid; gap: var(--space-4); grid-template-columns: 1fr; align-items: start; }
	.jump { max-width: 22rem; display: flex; gap: var(--space-3); align-items: start; flex-wrap: wrap; }
	.jump :global(.field) { flex: 1; min-width: 8rem; }
	.jump :global(.btn) { margin-top: 1.75rem; }
	.keys { margin: 0; font-size: var(--text-xs); color: var(--muted); }
	.seats { display: grid; gap: var(--space-4); grid-template-columns: 1fr; }
	.log { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.35rem; font-size: var(--text-sm); }
	.log li { display: flex; gap: var(--space-3); padding: 0.3rem 0.5rem; border-radius: var(--radius-md); color: var(--muted); }
	.log li.cur { color: var(--text); background: var(--surface-2); border: 1px solid var(--line-strong); }
	.t { flex: none; min-width: 2.6rem; font-variant-numeric: tabular-nums; font-weight: 600; }
	.txt { white-space: pre-line; overflow-wrap: anywhere; min-width: 0; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
	.help { font-size: var(--text-sm); color: var(--muted); }
	.help summary { cursor: pointer; color: var(--accent-strong); font-weight: 600; width: max-content; }
	.help p { margin: var(--space-2) 0 0; max-width: 46rem; }
	/* Narrow screens: the items wrap, so a dot could end a line; the gap alone separates them. And the ghost
	   button's invisible padding would indent it when it wraps under the file button. */
	@media (max-width: 599px) {
		.sep { display: none; }
		.pick { flex-direction: column; align-items: flex-start; gap: var(--space-2); }
		.pick :global(.btn.ghost) { margin-inline-start: -1rem; }
	}
	@media (min-width: 768px) {
		.seats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.opts { grid-template-columns: 12rem 1fr; }
	}
</style>
