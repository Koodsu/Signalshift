# Signalshift · v1.2

[Run the public demo](https://signalshift-traffic-lab.bradyvb.chatgpt.site) · [Trial data](results.csv) · [SUMO replay](sumo-city.csv)

What could a traffic signal do with a message saying “I’ll arrive in 30 seconds”? Signalshift runs the same trips through five controllers in a browser. It separates the effect of simulated navigation reports from the effects of better sensing and earlier exit reservations.

![A matched replay of vehicle detection and route-aware signal control](preview.png)

Open **Signalshift.html** offline or use the public demo. Change GPS participation during a run, switch the right map, or click a junction to inspect its incoming reports. Try **Benchmarks → Feature tests** to mute the reports while keeping the rest of the controller intact. All navigation data is simulated locally. This project is independent of Google and Apple.

## What changed

- **v0.9** estimates the stopping distance of approaching drivers and penalizes an early green change. The advanced controllers reserve exit space earlier, while retaining amber, clearance and conflict checks. The live display tracks hard brakes, mean absolute jerk and same-lane closing events.
- **v1.0** sends route forecasts up to eight junctions ahead. Updated packets replace outdated turn predictions. The controller combines a common upstream estimate with confidence-weighted arrivals inside a 42-second decision horizon. The 90-second chart includes a historical flow estimate and adjusts for drivers who do not share. Optional speed advice aims at an estimated service window. It is off by default.
- **v1.1** adds a Minneapolis map, measured freeway demand profiles, a 13-junction SUMO replay and 2,000 short randomized cases.
- **v1.2** adds live comparisons against both detection and coordinated control, a recording mode, downloadable metrics and experiment filters.

## Results

The original 200 cases have 144,284 measured trips per policy. Both 25- and 49-junction grids use 60 seconds of warm-up, 600 seconds of demand at 50% load and a full drain. Each driver has a free-flow reference on their original empty route. Delay includes waiting to enter, slowing, queueing and restarting. Totals are pooled over trips. Negative percentages mean lower totals than vehicle detection.

| Controller | Mean extra seconds | Delay | Stops | Hard brakes | Pedestrian wait |
|---|---:|---:|---:|---:|---:|
| Vehicle detection | 60.76 | — | — | — | — |
| Coordinated | 46.86 | −22.87% | −21.27% | −0.08% | +5.91% |
| Q-learning hybrid | 46.85 | −22.89% | −20.70% | −1.08% | +5.79% |
| Route-aware, 50% sharing | 46.55 | −23.38% | −21.42% | −0.58% | +6.93% |

All three advanced controllers beat detection on delay in all 200 cases. They also have access to lane positions, speed, immediate turn intent and downstream storage. Exit reservation begins within a distance of speed squared divided by 10 plus speed times a lead time. The lead time is 0.35 s for detection, 2.4 s for the advanced controllers and 3.8 s for the early-booking experiment. Detection retains its previous controller and physical parameters. The Q hybrid reuses the frozen v0.8 policy trained on 56 episodes and permits overrides in close decisions. Retraining with train.cjs changes the policy.

### How much did navigation add?

The GPS system and coordinated controller receive identical lane observations, use the same booking rule and face the same demand. The only additional input during ordinary scored runs is the simulated route forecast. Negative values below favor GPS. Intervals are descriptive paired percentile bootstraps by seed, 2,000 resamples. These are related synthetic experiments with limited scenario diversity.

| Test | Cases | GPS minus coordinated, seconds per trip | 95% interval |
|---|---:|---:|---:|
| Original grids | 200 | −0.31 | −0.76 to +0.19 |
| Fresh 25-junction cases | 40 | +0.12 | −0.82 to +1.21 |
| Short 9-junction cases | 2,000 | +0.02 | −0.03 to +0.07 |
| Minneapolis model | 40 | −4.57 | −7.50 to −1.51 |

Most of the main improvement comes from shared features. The small incremental GPS benefit on the original grids is inconclusive. Zero participation and muting the reports match coordinated control in the 40 fresh cases. At 50% sharing, turning on speed advice increased hard brakes to 39.47% above detection in those cases. In the same suite, reverting to late booking raised hard brakes to 36.61% above detection. The standard booking setting gave +1.95%. A separate 12-case full-demand test gave 16.12% less delay and 19.41% fewer hard brakes with GPS than detection.

### Tradeoffs

The route-aware controller recorded 32,569 hard braking events versus 32,758 for detection in the main suite. Its average absolute jerk across cases was 0.346 versus 0.377 m/s³. Mean pedestrian wait rose from 7.52 to 8.05 seconds. Signal changes rose 9.09% despite a hold penalty. On the short suite delay fell 17.91% but hard brakes rose 47.69%. The system still needs work on conflicts and walk priority.

Hard brakes count entries into deceleration above 3 m/s². Jerk is sampled every 0.1 seconds. Same-lane close calls count crossings below 1.5 seconds of projected time to collision when the trailing car exceeds 1 m/s. This narrow diagnostic yielded zero events in the main study. It omits crossing conflicts and the engine limits movement when space runs out. Distance clamps activated 13 times for GPS and 8 times for detection. No real-world safety or deployment claims follow from this model.

## City and data sources

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provided the 13 Minneapolis signal positions in [city.js](city.js), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The file preserves OSM node IDs and geographic coordinates. The diagram rotates the local axes, connects adjacent nodes by inferred two-way streets, and simplifies lane geometry, one-way restrictions and signal plans.

The demand sample is adapted from John Hogue, [Metro Interstate Traffic Volume](https://doi.org/10.24432/C5X60B), UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 05:00, 08:00, 16:00 and 22:00 westbound I-94 counts for October 3, 2012 are 2,718, 6,511, 6,137 and 1,777 vehicles per hour. The experiment distributes half those rates across the network with synthetic origins, destinations and walking demand. These are freeway counts transferred to a downtown example. They do not measure traffic at those lights.

[SUMO](https://sumo.dlr.de/) 1.29.0 independently replayed 643 trips per policy in three four-minute demand traces, using recorded phases on all 13 junctions. Every vehicle finished with zero reported teleports and collisions. For detection, coordinated and GPS respectively, Signalshift averaged 109.81, 95.51 and 96.97 seconds of total travel. SUMO averaged 86.75, 65.49 and 67.59 seconds. The replay uses SUMO car following, a single vehicle class and recorded walk phases without simulated pedestrians. Its queues do not feed back to Signalshift. Absolute travel times differ materially. Field validation remains open.

## Reproduce

Use Node.js 22+ and Python 3. The browser demo and main tests have no package dependencies. The optional replay expects sumo and netconvert on PATH.

```sh
node validation.cjs
node benchmark.cjs study
node benchmark.cjs extra
node benchmark.cjs short
node benchmark.cjs comfort
python3 merge.py
python3 analysis.py
python3 replay.py
node build.cjs
```

The included CSV files allow skipping benchmark regeneration. JOBS controls worker count. The merger verifies completion, matched demand and free-flow totals, and equivalence of zero participation and muted GPS with coordinated control. Scored runs use deterministic driver traits and fixed random seeds. The benchmark samples lane membership, overlap, vehicle conservation and crossing conflicts every 20 seconds.

The combined dataset contains 7,916 runs in 2,292 distinct cases. Match on pattern, seed, size and load. Modes 1–4 are detection, coordinated, Q hybrid and GPS. The fixed-time demo is a historical control. Variants 0–6 select standard, reports muted, advice enabled, hold disabled, high noise and lag, late booking and early booking. Divide summed loss_s by summed finished. The size column records grid width for synthetic grids and the node count 13 for Minneapolis. Patterns 0–3 mean morning, balanced, stadium and light traffic or the four ordered times on the city map. Short trials run 120 seconds at five demand levels, so only the first 15 seconds of the stadium surge appear.
