# Exercise content review checklist

All 22 V1 exercises in `src/domain/exercises.ts` are **original draft text** (`provenance.reviewed: false`). Before a public release, each entry must be checked by a qualified reviewer (e.g. a certified strength coach or physiotherapist):

- [ ] Setup is safe and achievable with the listed equipment; stable/immovable support is specified where needed
- [ ] Cues are accurate, one idea each, beginner-readable
- [ ] Breathing guidance is reasonable
- [ ] Common mistakes are real and correctly described
- [ ] Warnings include a pain stop; no invented medical contraindications
- [ ] Regressions/progressions are genuinely easier/harder and safe
- [ ] Alternatives match the movement pattern/primary muscle
- [ ] Load convention (per dumbbell / total / bodyweight / band) and unilateral flag are correct
- [ ] Default rep/time and rest ranges match the spec heuristics (section 6.1)
- [ ] No images/videos shipped unless original or licensed, with provenance recorded

When an entry passes, set `provenance.reviewed: true`, record the reviewer and date in a changelog entry, and bump `LIBRARY_VERSION` if content changed.
