// Draft guidebook text. Swap in the finished one through GUIDEBOOK_URL in config.js.
const SKILLS = [
  ['Breath control', 'Enough air to finish a line without gasping', 'breath support for singers'],
  ['Range', 'How low and high you sing comfortably', 'how to extend vocal range safely'],
  ['Pitch', 'Hitting and holding the right note', 'pitch exercises for singers'],
  ['Registers', 'Chest, head and mix, and moving between them', 'chest voice head voice mix'],
  ['Riffs and runs', 'Moving quickly through several notes', 'beginner riffs and runs'],
  ['Dynamics', 'Going soft and loud on purpose', 'vocal dynamics singing'],
  ['Vocal texture', 'Breathy, raspy, fry, cry', 'vocal fry cry rasp singing'],
  ['Tone', 'The color of your voice', 'how to improve singing tone'],
  ['Diction', 'Singing words clearly', 'diction for singers'],
  ['Phrasing', 'Where you breathe, stretch and land each line', 'vocal phrasing tips'],
  ['Timing', 'Staying in the pocket with the beat', 'singing on beat timing'],
  ['Vibrato', 'The natural wave in a held note', 'how to find vibrato'],
  ['Stamina', 'A whole song without wearing out', 'vocal stamina exercises'],
];

export const GUIDE = `
<p class="small" style="margin-bottom:10px">Yours to keep. Use it during your season, and come back any time you want to get back into a practice rhythm.</p>
<details class="gd" open><summary>Welcome to The Green Room Frequency</summary>
<p>A space to sing in front of people every week. Each season we meet on Zoom, everybody sings, and we grow together. Every season ends with a showcase where you sing for the room.</p>
<p><b>How we do things in here</b></p>
<ul><li>Feeling over perfect. I'd rather believe you than hear every note land.</li><li>Let it be messy. Cracks, breaks and shaky takes are part of it.</li><li>No comparing. Your voice isn't supposed to sound like hers.</li><li>Show up for each other. Hype somebody up in the group.</li><li>You're in control of your progress. This book gives you the tools; you do the work.</li></ul>
</details>
<details class="gd"><summary>What practice actually looks like</summary>
<p>Practice is not singing your song top to bottom 20 times and hoping it gets better. 15 to 20 minutes with a plan beats an hour of just running it.</p>
<ol><li><b>Loosen up (1 to 2 min).</b> Three slow breaths. Shake out your hands, roll your neck and shoulders.</li><li><b>Warm up (5 to 10 min).</b> Every time, before you sing anything.</li><li><b>First take.</b> Record your verse and chorus before you work on anything. No fixing yet.</li><li><b>Work on one thing.</b> Pick this week's focus from your Saturday check-in. Go slow on the part that gives you trouble.</li><li><b>Take after practice.</b> Record again once you've put some work in.</li><li><b>Final take.</b> Your last run of the day.</li><li><b>Quick journal note.</b> Two minutes. What went well, what to work on.</li><li><b>Cool down and drink water.</b> A few gentle hums or lip trills, then rest.</li></ol>
<p><b>Getting to know your song</b></p>
<ul><li>What's the main feeling of this song, in one word?</li><li>What's the story? What is the person singing going through?</li><li>How do you relate to it? Where have you felt this?</li><li>Who are you singing it to?</li><li>What do you want people to feel when they hear you?</li></ul>
<p><b>What a week looks like</b></p>
<ul><li><b>Class day:</b> sing, get feedback, hear what to work on.</li><li><b>Practice days:</b> the daily routine above.</li><li><b>Saturday:</b> your deeper journal check-in and next week's focus.</li><li><b>1-2 rest days:</b> your voice needs it. Listen to music, don't sing.</li></ul>
<p>Missed a day? Fine. Pick it back up the next day. Consistent beats perfect.</p>
</details>
<details class="gd"><summary>Warm-ups and vocal health</summary>
<p>Your voice lives in your body, so take care of the body and the voice follows. I'm not a doctor; this is everyday care, not medical advice.</p>
<p><b>Warm up every time you sing.</b> Yes, even if you hate warm-ups. 5 to 10 minutes, easy and gentle:</p>
<ul><li>Humming, soft and low, then sliding up and down</li><li>Lip trills (the motorboat sound)</li><li>Sirens on "ng" or "oo", sliding low to high and back</li><li>A few gentle scales in a comfortable range</li></ul>
<p><b>Daily care</b></p>
<ul><li>Drink water all day. Room temperature is easiest on your voice.</li><li>Easy on the caffeine and alcohol, especially before you sing.</li><li>Sleep. A tired body shows up in your voice.</li><li>Cool down after you sing.</li><li>Rest at least one day a week.</li></ul>
<p><b>Know when to stop</b></p>
<ul><li>Stop if it hurts, burns or scratches. Singing should never hurt.</li><li>If you're hoarse or losing your voice, rest it. Don't push through.</li><li>Sick? Rest and listen to music instead.</li><li>If you're hoarse for more than a couple of weeks, see a doctor.</li></ul>
</details>
<details class="gd"><summary>Your progress playlist</summary>
<p>Recording yourself gets you used to hearing your own voice, and shows you how far you've come when your brain says you haven't moved at all.</p>
<ul><li><b>At least 1 take a day:</b> your first take, before you work on anything.</li><li><b>Up to 3 takes a day:</b> first take, after practice, and final.</li><li>When you're ready for a fresh one, start Vol. 2.</li></ul>
<p><b>Don't delete your takes.</b> This is not a "best takes" playlist. The rough ones are the proof.</p>
<p><b>When to listen back</b></p>
<ul><li><b>Every Saturday:</b> listen to one take from the week. Write down one thing you hear.</li><li><b>Halfway through:</b> play your very first take next to your latest one.</li><li><b>Before the showcase:</b> play your very first take next to your final take. Celebrate that.</li></ul>
<p>Listen like you would for a friend. Notice, don't judge.</p>
<button class="btn s" data-act="go" data-tab="playlist">Open my playlist</button>
</details>
<details class="gd"><summary>Your practice journal</summary>
<p>Quick notes every day, then one deeper look on Saturday to plan your next week.</p>
<button class="btn s" data-act="go" data-tab="journal">Open my journal</button>
</details>
<details class="gd"><summary>Singer skills to look up</summary>
<p>When your Saturday check-in says you need help with something, search these words. Work on one skill at a time.</p>
${SKILLS.map(k => `<div class="sk"><b>${k[0]}</b>${k[1]}<br><i>Search: "${k[2]}"</i></div>`).join('')}
</details>`;
