# SIGNAL_MATH: noise baseline, speech activity, nasalance, airflow, daily check

> **สรุปภาษาไทย:** โมดูลใน `src/signal/calc/` คำนวณค่าจากข้อมูลที่เครื่องส่งมา: ค่าฐานเสียงรบกวน (เงียบ 3 วินาที),
> ช่วงที่นับเป็นเสียงพูด (ต้องดังกว่าค่าฐาน **และ** ดังถึงขั้นต่ำ), nasalance ต่อครั้ง, ลมจมูกเฉพาะช่วงพยัญชนะแรงดันสูง
> (ตัดช่วงหายใจ) และเช็กก่อนเล่น 15 วินาที (ฮัม "มมม" + "ปาปา")
> **ทุกเกณฑ์เป็นค่าตั้งต้นของต้นแบบ** ยังไม่ได้วัดกับเครื่องจริง ต้องทดสอบกับผู้ใหญ่ในทีมและเทียบกับ Nasometer ก่อนใช้กับเด็ก
> เครื่องนี้ไม่ได้วินิจฉัยหรือรักษาโรค และไม่อ้างว่าแม่นยำ

Status: **prototype, never run against the real device.** The tests use only synthetic streams (no child data, no
audio). Every number below needs validation (see "What needs validation"). The device does not diagnose or treat
anything, and these values are training feedback, not clinical measurements.

All modules are pure TypeScript with no React, DOM, clock or randomness. Time always comes from the caller, so the
same input always gives the same output (tested: "is deterministic: the same stream gives the same result").

```
device window (≈25 ms) ─► CalcSample
                           │
 quiet 3 s ─► baseline.ts ─┼─► floors (per channel, band & wide) + airflow rest + validity
                           ▼
              activity.ts: per window → active? useForNasalance? why?
                           │
         ┌─────────────────┼────────────────────┐
         ▼                 ▼                    ▼
   utterance.ts       airflow.ts          dailyCheck.ts
   nasalance of one   nasal emission in   settle → hum → papa → result
   attempt            consonant windows   (uses baseline + activity + utterance)
```

## Input: `CalcSample` (`src/signal/calc/sample.ts`)

`CalcSample` is a structural type: `t`, `speechDetected`, and optionally `nasalPercent`, `nasalDb`/`oralDb`
(wide-band dBFS pair), `nasalRms`/`oralRms` (band RMS pair, 350–650 Hz, full scale 1.0), `clip`, `airflow`, `seq`.
A `SignalSample` that carries the protocol-v2 fields can be passed in as it is. JSON `null` means digital zero (a dead
channel).

- **Level kinds are never mixed.** `band` = 20·log10(RMS) of the band pair; `wide` = the wide-band dBFS pair. A band
  level is only compared with a band floor, and a wide-band level only with a wide-band floor. With
  `levelKind: "auto"`, band is preferred because nasalance is computed from the band.
- **One clock.** `t`, and every `now` passed to `BaselineCollector` / `DailyCheck`, must be on the same clock. A device
  clock (`deviceMs`) mapped onto the page clock is better than receipt time, because receipt time jitters with Wi-Fi.
- A dead channel is a wide-band level ≤ −96 dBFS (same line as `QUALITY_DEFAULTS.deadDb`), or a level that is not a
  finite number. Band RMS counts as dead only at exactly 0: a live INMP441 in a quiet room can read below −96 dBFS in a
  300 Hz band.

## a. Noise baseline (`baseline.ts`)

`computeBaseline(samples, {startT, endT}?, config?)`, or `BaselineCollector`: `start(now)` → `push(s)` → `isDone(now)`
→ `finish(now)`.

1. **Loud windows.** A window is loud if the firmware says `speechDetected`, or if either channel is ≥ its
   provisional floor (the median of all windows) + `spokeMarginDb`.
2. **Floors.** For each channel and level kind, `db` = the median and `p90Db` = the 90th percentile of the quiet
   (not loud) windows. `bandRms` = the median band RMS of the quiet windows.
3. **Airflow at rest.** Computed from the quiet windows: `mean` and `sd` (n − 1), plus `median` and
   `robustSd` = 1.4826·MAD. The rest level used later is the median and the spread is `robustSd`, because the window
   includes quiet breathing and one breath peak must not move them. When there is no airflow data the result is
   `undefined`, never 0.
4. **Problems**, reported in this order (the first one picks the child message):

| code | rule | child message key → text | retry |
|---|---|---|---|
| `too-few-samples` | rate < 20 Hz, a gap > 300 ms, or no data | `baseline.connection` "เครื่องส่งข้อมูลมาไม่ครบ ขอผู้ใหญ่ช่วยดูเครื่องหน่อยนะ" | no |
| `too-short` | window < 2000 ms | `baseline.tooShort` "ขอเงียบอีกแป๊บนึงนะ" | yes |
| `nasal-dead` / `oral-dead` | dead in > 50 % of windows (either level kind) | `baseline.channel` "เครื่องยังได้ยินเสียงไม่ครบสองข้าง ขอผู้ใหญ่ช่วยดูเครื่องหน่อยนะ" | no |
| `spoke-during-window` | loud windows > 15 %, **or** room-too-loud with level spread p90−p10 > 10 dB | `baseline.spoke` "มีเสียงพูดแทรกนิดนึง เงียบด้วยกันอีกรอบนะ" | yes |
| `room-too-loud` | louder channel floor > −55 dBFS wide or > −65 dBFS band, with a steady level | `baseline.roomTooLoud` "ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ" | no |

Notes (these do not block): `no-level-data` (an old device: only firmware speech can be checked), `no-band-level`,
`no-airflow`.

| default | value | reason |
|---|---|---|
| `durationMs` / `minDurationMs` | 3000 / 2000 | brief 4.2: 2–3 s |
| `minRateHz`, `maxGapMs` | 20, 300 | brief 4.1 (≥ 20 /s); 300 ms = the processor's stale limit |
| `spokeMarginDb`, `maxSpokeFraction` | 10 dB, 0.15 | a voice is ≫ 10 dB over a room; 15 % ≈ 450 ms, so a cough or click is tolerated |
| `maxRoomDb.wide` | −55 dBFS | INMP441: −26 dBFS at 94 dB SPL → −55 dBFS ≈ 65 dB SPL at the mic. With a 12 dB margin, speech then needs ≥ −43 dBFS, about the existing `quietDb` (−45) |
| `maxRoomDb.band` | −65 dBFS | a 300 Hz band holds roughly 10 dB less broadband room noise (estimate) |
| `maxSteadySpreadDb` | 10 dB | fans and traffic vary a few dB; a person talking for most of the window varies 20–50 dB (otherwise the median *is* the voice and it would wrongly read as a loud room) |

Evidence: `baseline.test.ts`. Tests cover a quiet room, a click, speech for 1 s, firmware-only speech, speech for most
of the window without the firmware flag, a loud room, a dead channel (zeros, JSON null, ≤ −96), 10 Hz data, a 0.5 s
hole, a 1.5 s window, no data, an old device, airflow statistics, and the collector.

## b. Speech activity (`activity.ts`)

`new ActivityDetector({ baseline | floors, config }).step(sample)` → `ActivityFrame`, or `detectActivity(samples, opts)`.

For each channel c, the level is L_c and its floor is F_c (same level kind).

- **Onset rule:** some channel c has `L_c − F_c ≥ marginDb` **and** `L_c ≥ absoluteMinDb[kind]`. The same channel
  must meet both: one channel being far over its floor while the other is loud enough is not enough. If no floor
  exists, only the absolute rule applies and the frame says so (`aboveFloorDb: null` → utterance flag `no-baseline`).
- **Hold rule (hysteresis):** the same, with `releaseMarginDb` and `absoluteMinDb − (marginDb − releaseMarginDb)`.
- **Firmware:** `combine: "both"` (default) also needs `speechDetected` for the onset and the hold. `"level"` ignores
  the firmware; `"firmware"` ignores the levels (kind = null).
- **State:** loudness that meets the onset rule starts a clock. Speech is confirmed on the first window
  ≥ `onsetHoldMs` later (the 3rd 25 ms window, ≈ 75 ms of sound). It stays active while the hold rule holds, and ends
  `hangoverMs` after the last window that met it. A data hole > `maxGapMs` resets the state, so unknown audio is never
  bridged.
- **`useForNasalance`** = active **and** this window meets the full onset rule **and** no clip **and** both channels
  alive. The onset-hold, `weak` (between the two margins) and `hangover` windows keep a word in one segment but never
  feed the ratio. This also fixes the review finding that the firmware's 150 ms hangover over room noise pulled values
  toward 50 % (test "the firmware's 150 ms hangover over room noise is not used for nasalance").
- Old devices with no levels: the firmware decides, and the result carries `no-level-check`. Set
  `requireLevel: true` to refuse them.
- `speechSegments(frames)` returns contiguous active runs. Each run starts at the first onset-hold window, which is
  where the voice began.

**Why the margin matters (derived, not measured).** Room noise N adds in power to both channels:
`A_c = √(S_c² + N²)`. The table shows the measured nasalance for a true value, with equal noise in both channels,
at an SNR taken relative to the louder channel:

| true \ SNR | 6 dB | 12 dB | 15 dB | 20 dB | 30 dB |
|---|---|---|---|---|---|
| 10 % | 31.5 | 21.0 | 17.1 | 12.9 | 10.4 |
| 20 % | 33.4 | 25.6 | 23.2 | 21.1 | 20.1 |
| 90 % (hum) | 68.5 | 79.0 | 82.9 | 87.1 | 89.6 |

This is why only windows that clear the full onset margin are used, and why a stricter margin, or noise subtraction,
may be needed after validation.

| default | value | reason |
|---|---|---|
| `marginDb` | 12 dB | brief asks 10–15; at +12 dB the bias on a true 20 % is ≈ +5.6 points (table) |
| `releaseMarginDb` | 6 dB | same pair as the firmware gate (+10 / +6) |
| `absoluteMinDb` | band −60, wide −55 dBFS | soft speech 3–5 cm from the lips ≈ −44 dBFS wide; a whisper ≈ −55 to −65 dBFS and has little energy in the band. This implements 4.3 "must be loud enough": relative **and** absolute |
| `onsetHoldMs` | 50 ms | rejects taps and clicks (< 50 ms) |
| `hangoverMs` | 150 ms | same as the firmware |
| `maxGapMs` | 300 ms | the processor's stale limit |

Evidence: `activity.test.ts`. Tests cover +11 vs +13 dB, a configurable margin, the absolute floor, per-channel floors,
both rules on the same channel, the onset hold, a click, the dip, the short and long pauses, the gap, the three
combine modes, the firmware hangover, band → wide fallback, never mixing kinds, old devices, clip and a dead channel,
and step vs batch.

## c. Utterance nasalance (`utterance.ts`)

`utteranceNasalance(frames, { noiseRms?, config? })`, computed over the windows with `useForNasalance`:

- **value** = `100 · ΣA_n / (ΣA_n + ΣA_o)`, where A is the band RMS amplitude (as in the firmware, not energy).
  A window without the RMS pair is left out. Only when no window has the pair is the fallback used: the mean of the
  device's `nasalPercent` (`method: "percent-mean"`).
- **`meanFrameRatio`** = the mean of the per-window ratios, reported alongside for comparison with a Nasometer-style
  average.
- **Why the sum ratio is the main value.** The sum ratio weights each window's ratio by its amplitude (A_n + A_o).
  Quiet windows near the margin have the worst SNR and are biased toward 50 % (table above), so they count less.
  Windows where one channel is nearly zero swing to 0 % or 100 % and do not dominate either. Test "ratio of sums vs
  mean of frame ratios": 8 windows of a loud vowel at 20 % plus 4 soft windows at 50 % give **21.2 %** as a sum ratio
  vs **30.0 %** as a mean of ratios. The mean of ratios is kept because, as far as we know (still to be confirmed with
  the Nasometer manual), a Nasometer reports a mean over frames. Comparing the two against a Nasometer is part of the
  validation.
- **Flags.** Blocking: `no-speech`, `no-value`, `too-short` (< 150 ms used), `clipped` (> 20 % of the speech windows,
  per DECISIONS). Informational: `nasal-weak` / `oral-weak` (the median of that channel over the used windows is
  < 6 dB above its floor, so the value is a noise-limited bound), `low-coverage` (used < 30 % of the speech windows),
  `no-level-check`, `no-baseline`. `usable` = no blocking flag. `value` is `undefined`, never 0, when nothing could be
  measured.
- **Optional noise subtraction** (`noiseRms` = `BaselineResult.bandRms`): `A_c = √max(0, rms_c² − noise_c²)`. It is
  off by default because it assumes steady noise. Test: noise at +12 dB biases a true 20 % to 25.6 %, and subtraction
  gives 20.0 %.

Evidence: `utterance.test.ts`.

## d. Nasal airflow (`airflow.ts`)

`nasalAirflow(frames, { rest: baseline.airflow, plan, config })`. There is no phoneme alignment, so the module works
as follows:

1. **Onsets** (`detectOnsets`): every speech-segment start, plus every window inside a segment that is loud and
   ≥ `onsetRiseDb` (9 dB) above the lowest level of the same kind in the previous `riseLookbackMs` (75 ms). Onsets are
   at least `minOnsetGapMs` (120 ms) apart. A stop's closure is a silent dip, so its burst shows up as a rise.
2. **Consonant window** = `[onset − 80 ms, onset + 40 ms]`: the closure and the burst, when oral pressure builds and
   the velum must be shut. A word-initial voiceless closure lasts roughly 60–120 ms.
3. **Syllable plan** from the caller (the lesson knows the word): `[{text:"มา", pressure:"nasal"}, {text:"ปา", pressure:"high"}]`.
   `pressure` describes the syllable's onset consonant: high = ป ต ก ส ช ฟ (and other stops and fricatives), low = ย ว ล ร ห,
   nasal = ม น ง ญ ณ, none = vowel-initial. Only `high` is judged (`judge` config).
   - Plan length = number of onsets → syllable i ↔ onset i (`matched`).
   - Every planned syllable is high → all onsets are judged (`all-high`).
   - Otherwise there is **no guess**: `plan-mismatch` and no metric.
   - Without a plan, every onset is judged. Callers must pass a plan whenever the word has a nasal or low-pressure
     sound. The test shows that without a plan the /m/ airflow reads as a leak.
4. **Breaths.** A run of airflow > rest + 3·robustSd that lasts ≥ 400 ms and lies ≥ 50 % outside speech segments is a
   breath. Its samples are removed from every window, including the part that touches a pre-onset window. A leak on
   one /p/ lasts about 100 ms and is not mistaken for a breath.
5. **Output.**
   - `emissionPeak` = max(airflow − rest median) and `emissionMean` = mean(airflow − rest median), over the judged
     windows. Both are unclamped: a slightly negative mean means "no emission".
   - `leakDetected` = peak > max(4·robustSd, `minLeakDelta`).
   - Everything is `undefined` (never 0) when there is no sensor (`no-sensor`), no speech, no rest level, a plan
     mismatch, or no judged window.
   - Without a baseline, the rest level is the 20th percentile of the airflow outside speech
     (`restSource: "attempt"`) and no leak verdict is given.
   - If the rest spread is 0 and `minLeakDelta` is 0, no verdict is given either, so a made-up 0 threshold never
     decides.

Known limits: a leak right after an exhale that merges with it into one ≥ 400 ms run is cut as a breath. Onsets inside
a segment need level data. The windows are fixed, not fitted to each child's closure length.

Evidence: `airflow.test.ts`. Tests cover a breath between words (ignored, while a naive max says +30), a leak on /p/
(peak ≈ 20, detected), /m/ excluded by the plan, a mismatch, all-high, no sensor, no speech, only nasal syllables,
no baseline, zero spread, and the mixed band/wide packets.

## e. Daily check (`dailyCheck.ts`, brief 4.8)

`new DailyCheck(config)`: `start(now)`, then `push(sample)` for every window and `tick(now)` from the game loop (so a
silent link still ends), `view(now)` for the screen, and `result()`. `runDailyCheck(samples, startT)` replays a stream.

Phases: **settle 3 s** (this window is the noise baseline) → **hum "มมม" 3.5 s** → **"ปาปา" 3.5 s** → result. That is
10 s plus the instructions, within the brief's 15 s. If someone speaks or the room is loud during settle, it
is repeated up to 3 times (team decision 10). `restartStep(now)` runs the current step again after a pause, a link drop
or a spoken prompt; it never uses up a repeat. Hum and
papa are measured with `detectActivity` + `utteranceNasalance` against the settle baseline.

The decision checks these rules in order; the first match wins:

| # | condition | outcome | detail |
|---|---|---|---|
| 1 | no data, or a gap > 1 s in any step | `noDevice` | `no-data` |
| 2 | settle: too few samples / dead channel / still loud after 3 repeats / still speech after 3 repeats | `noDevice` / `refit` / `noisyRoom` / `noisyRoom` | `no-data` / `channel-dead` / `room-too-loud` / `spoke` |
| 3 | clipping in > 20 % of hum or papa | `refit` | `clipped` |
| 4 | hum or papa < 250 ms usable | `tooQuiet` | `hum-quiet` / `papa-quiet` |
| 5 | papa ≥ hum | `refit` | `inverted` |
| 6 | hum < `humMinPct` (50) | `congested` | `hum-low` |
| 7 | hum − papa < `minSeparationPts` (20) | `refit` | `separation-small` |
| 8 | otherwise | `ok` | — |

| outcome | child text | flagForClinician | switchToNonMeasuringGame | canRetry |
|---|---|---|---|---|
| ok | "เครื่องพร้อมแล้ว ไปเล่นกันเลย" | false | false | false |
| refit | "ลองใส่เครื่องใหม่อีกทีนะ" (dead mic: `baseline.channel`, ask an adult) | true | true | true |
| congested | "วันนี้คัดจมูกไหม วันนี้ไปเล่นเกมสนุก ๆ กันก่อนนะ" | true | true | false |
| tooQuiet | "ลองฮัมกับพูดด้วยเสียงปกติอีกครั้งนะ" (never "louder", never "shout") | true | true | true |
| noDevice | "ยังไม่เจอเครื่องเลย ขอผู้ใหญ่ช่วยดูหน่อยนะ" | true | true | true |
| noisyRoom | "ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ" | true | true | true |

`noisyRoom` is an extra outcome beyond the four the brief names. A loud room is neither a fitting problem nor
congestion, and calling it "refit" would send the child to fix the wrong thing. **`affectsStreak` is always
`false`**: the module cannot see or touch streaks (test "never touches streaks"). A UI that offers a retry should only
clear the flag if the retry gives `ok`.

**Per-child thresholds.** For a child with marked hypernasality, "ปาปา" can read 40–60 %, and the generic 20-point
separation would say "refit" every day. `dailyCheckConfigFromReference({humPct, papaPct})`, using the child's own good
values recorded at the clinic, gives `humMinPct = ref hum − 15` (≥ 20) and `minSeparationPts = ½ · reference
separation` (≥ 5). Test: hum 65 / papa 50 fails with the generic values and passes with the reference (68, 50).

| default | value | reason |
|---|---|---|
| `settleMs`, `humMs`, `papaMs` | 3000, 3500, 3500 | 2–3 s quiet (4.2); ~3 s per task + time to react; total ≤ 15 s (4.8) |
| `humMinPct` | 50 | a fitted device should read /m/ far above 50 % even with baffle crosstalk (the table shows 79 % at +12 dB SNR); low → nose blocked |
| `minSeparationPts` | 20 | typical: hum 80–90, papa 10–25. Collapse toward 50/50 = baffle not sealing / device loose |
| `minUsedMs` | 250 | a quick "ปาปา" (two ~200 ms vowels) gives ≈ 350 ms of used windows (test) |
| `maxGapMs` | 1000 | longer than any Wi-Fi hiccup the processor tolerates; shorter than a step |
| `maxSettleRetries` | 3 | team decision 10 (21 Dec 2026): three repeats, then offer the listening game |

Evidence: `dailyCheck.test.ts`. Each outcome has a fake stream: ok, quick papa, separation, inverted, congested, hum
too quiet, no papa, no data, a link drop, a loud room, a dead channel, clipping, settle repeats (speech and loud room), step restarts, the
phase walk, streaks, determinism, and the reference thresholds.

## What needs validation (before any child uses it)

1. **Floors and limits on the real baffle and mics.** Measure quiet-room levels at home and at the clinic. Set
   `maxRoomDb`, `absoluteMinDb` and `deadDb` from that data, not from datasheet arithmetic.
2. **Margin.** With team adults, record oral and nasal sentences at several room-noise levels. Check that the bias
   (table above) stays small at 12 dB, or raise the margin, or turn on noise subtraction.
3. **Sum ratio vs mean of ratios vs Nasometer.** Run both on the same recordings as a Nasometer and keep the one that
   agrees better. Confirm in the Nasometer manual how it averages.
4. **Onset hold / hangover / rise detection** on real children's speech rate. Check how often the onsets found match
   the syllable plan (the `plan-mismatch` rate).
5. **Airflow.** Choose the sensor (model and unit still unknown), measure its response time (< 50 ms asked), measure
   rest spread, and set `minLeakDelta` in its unit. Check the 80/40 ms windows against real closure durations and
   validate the breath rule.
6. **Daily check.** Record hum and "ปาปา" from adults: fitted, deliberately loosened, swapped channels, with a blocked
   nose (pinched). Check that the outcomes separate. Collect clinic reference values per child.
7. **Mic sensitivity matching** (±1 dB between INMP441s ≈ ±2.5 points). A per-device calibration offset is not
   implemented here yet.

## How to call these modules

**Transport (agent #1, `src/signal/types.ts` v2).**

- Nothing to change for the math. Pass each parsed reading with its time: any object with the fields above is a
  `CalcSample`.
- Keep `null` for digital-zero dB/RMS (or −Infinity). Never turn a missing value into 0: 0 RMS means a dead channel.
- Send both pairs whenever the device has them. Choose one clock for `t` and use it for every `now` as well.

```ts
import { ActivityDetector, BaselineCollector } from "../signal/calc";
const collector = new BaselineCollector();
collector.start(now);                       // show CHILD_TEXT["daily.prompt.settle"]
onPacket((s) => collector.push(s));          // pseudo-code: wherever the transport receives a packet — every packet, not once per render frame
if (collector.isDone(now)) {
  const baseline = collector.finish(now);   // if !baseline.ok: CHILD_TEXT[baseline.messageKey!], retry if baseline.retry
  const detector = new ActivityDetector({ baseline });
  // per packet: const f = detector.step(s); visuals may use f.active; scoring uses f.useForNasalance
}
```

**Lessons / games (per attempt).**

```ts
import { detectActivity, utteranceNasalance, nasalAirflow } from "../signal/calc";
const frames = detectActivity(attemptSamples, { baseline });
const nas = utteranceNasalance(frames);       // nas.usable ? nas.value : ask again gently
const air = nasalAirflow(frames, { rest: baseline.airflow, plan: word.syllables }); // air.emissionPeak may be undefined
```

**Data / dashboard.**

- Store `nas.value`, `nas.method`, `nas.meanFrameRatio`, `nas.flags`, `nas.coverage`, `air.emissionPeak`,
  `air.emissionMean`, `air.windowsUsed`, `air.reason`, the baseline floors and `deviceId` with each record.
  `undefined` stays empty (never 0).
- Daily check: store `outcome`, `detail`, `humPct`, `papaPct`, `separationPts` and `flagForClinician` for the day.
  Show `ADULT_TEXT.daily[detail]` to the clinician.
- Never change a streak from the daily check.

**Daily check screen.**

```ts
const check = new DailyCheck(child.reference ? dailyCheckConfigFromReference(child.reference) : {});
check.start(now); // per packet: check.push(s); per animation frame: check.tick(now); show CHILD_TEXT[check.view(now).promptKey!]
const r = check.result(); // r.switchToNonMeasuringGame → non-measuring games today; r.flagForClinician → tag the day
```

## Open questions

- The airflow unit and sensor model: `minLeakDelta` cannot be set until they are known.
- Should the per-attempt baseline be re-measured each session, or reused from the daily check (`result.baseline`)
  for the whole session? The current proposal is to reuse it, and re-measure if a game runs longer than about 15 min.
- The firmware could send a hangover flag and accept a "re-learn floor" command (HARDWARE_REQUESTS). That would let
  `combine: "both"` drop the firmware's own 150 ms tail without relying on levels.
