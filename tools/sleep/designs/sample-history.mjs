import {latestWeek, members, metricKeys, sampleReadings, sampleWeek, weeklyAxis} from './sample.mjs';

// Three earlier fictional weeks, oldest first. Rest days are zero and gaps are null.
const history = {
  you: {
    sleep: [442,434,468,457,421,448,453, 427,441,464,479,443,416,452, 436,443,459,451,428,446,462],
    recovery: [60,65,78,73,56,61,68, 54,66,80,82,75,52,73, 64,63,75,70,58,65,77],
    workout: [42,0,58,82,0,44,51, 0,55,72,36,0,48,65, 50,36,0,63,61,0,45]
  },
  alexandria: {
    sleep: [472,486,459,461,480,464,472, 442,454,480,491,457,466,478, 469,481,489,474,455,460,478],
    recovery: [75,84,80,73,77,69,83, 62,73,87,84,76,81,78, 79,85,82,74,67,75,80],
    workout: [35,37,0,48,0,28,40, 28,0,40,42,30,0,38, 32,36,0,45,38,0,31]
  },
  morgan: {sleep: [447,455,469,457,454,441,452, 442,450,454,467,440,453,456, 455,462,439,451,449,452,462]},
  jordan: {
    sleep: [425,405,443,421,389,414,432, 407,420,448,464,432,406,438, 420,443,458,482,468,449,474],
    recovery: [63,53,70,66,45,58,64, 51,59,69,78,63,52,66, 57,64,71,80,72,62,75],
    workout: [44,0,76,65,0,48,92, 0,55,65,0,81,65,70, 56,75,0,94,82,0,68]
  },
  priya: {
    sleep: [465,478,null,461,473,485,490, 472,480,486,478,null,467,484, 489,477,469,484,496,481,477],
    workout: [35,0,null,45,56,0,65, 0,58,30,0,62,48,0, 61,0,35,56,0,47,82]
  },
  avery: {
    sleep: [421,null,448,434,442,414,430, 422,430,442,465,436,445,451, 441,428,436,449,422,null,453],
    workout: [0,null,60,55,0,42,70, 44,0,71,58,0,43,65, 0,50,67,54,0,null,60]
  },
  taylor: {
    sleep: [432,445,419,440,411,438,430, 401,419,442,437,423,433,419, 438,421,452,445,421,411,430],
    recovery: [84,89,76,81,77,87,81, 71,74,88,80,72,85,78, 82,77,90,86,75,70,84],
    workout: [33,0,35,56,0,20,47, 25,0,40,50,0,32,41, 32,0,42,51,0,46,33]
  },
  sam: {
    sleep: [448,460,453,479,454,467,null, 451,471,463,451,468,null,452, 459,470,483,476,454,461,462],
    recovery: [70,75,72,83,68,76,null, 65,77,73,66,76,null,72, 73,77,85,80,69,72,78],
    workout: [0,44,0,55,42,0,null, 42,0,32,0,55,null,0, 0,46,0,51,38,0,40]
  }
};

function earlierWeek(start, index) {
  const roster = members.map((person, memberIndex) => {
    const record = history[person.id];
    const seven = values => values?.slice(index * 7, index * 7 + 7);
    const sleep = seven(record?.sleep) ?? Array(7).fill(null);
    const readings = sampleReadings(memberIndex, person.provider, sleep, seven(record?.recovery), seven(record?.workout));
    return {...person, readings};
  });
  return sampleWeek(start, roster);
}

export const ladderWeeks = [...['2026-10-29','2026-11-05','2026-11-12'].map(earlierWeek), latestWeek];
export const ladderAxes = Object.fromEntries(metricKeys.map(key => [key, weeklyAxis(key, ladderWeeks)]));

export function ladderWeek(start, night) {
  return ladderWeeks.find(week => week.start === start)
    ?? ladderWeeks.find(week => week.dates.includes(night))
    ?? latestWeek;
}

export function switchWeek(current, target, night) {
  return {week:target.start, night:target.dates[current.dates.indexOf(night)] ?? ''};
}
