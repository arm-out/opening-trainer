// From Lichess: https://github.com/lichess-org/lila/tree/master/public/sound/standard
import captureUrl from '#lib/sounds/Capture.mp3';
import errorUrl from '#lib/sounds/Error.mp3';
import moveUrl from '#lib/sounds/Move.mp3';

export type Sound = 'move' | 'capture' | 'mistake';

const URLS: Record<Sound, string> = { move: moveUrl, capture: captureUrl, mistake: errorUrl };
/** Lichess's default. */
const VOLUME = 0.7;
/** Browsers hold sound back until the first click or key press. Drop sounds that were held. */
const MAX_DELAY = 250;

const buffers = new Map<Sound, Promise<AudioBuffer>>();
let context: AudioContext | undefined;

export async function playSound(sound: Sound) {
	const requested = performance.now();
	context ??= new AudioContext();
	const [buffer] = await Promise.all([load(sound, context), context.resume()]);
	if (performance.now() - requested > MAX_DELAY) return;
	const source = new AudioBufferSourceNode(context, { buffer });
	source.connect(new GainNode(context, { gain: VOLUME })).connect(context.destination);
	source.start();
}

function load(sound: Sound, context: AudioContext): Promise<AudioBuffer> {
	let buffer = buffers.get(sound);
	if (!buffer) {
		buffer = fetch(URLS[sound])
			.then((response) => response.arrayBuffer())
			.then((data) => context.decodeAudioData(data));
		buffers.set(sound, buffer);
	}
	return buffer;
}
