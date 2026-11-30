# Prasav Vaani (प्रसव वाणी)

**A labour-room chart that listens.** Nurses in India's government labour rooms must chart every labour on the WHO partograph, but their hands are gloved and sterile during the very checks they must record. Prasav Vaani lets a nurse speak each reading in Hindi or English ("वाणी, बेड तीन, छह सेंटीमीटर, धड़कन एक सौ छत्तीस"). It reads the numbers back, waits for "हाँ", plots the partograph, reminds her when each check is due, and calls the medical officer the moment a woman crosses the alert line.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Healthcare track.

## Run it

```bash
docker compose up
```

Open <http://localhost:3000>. No `.env` file or API key is needed.

Then:

1. Click **Start shift** and allow the microphone. Use Chrome or Edge, because voice input uses the browser's built-in speech recognition.
2. Say **"वाणी, बेड तीन, छह सेंटीमीटर, धड़कन एक सौ छत्तीस"**, then **"हाँ"** when it reads the numbers back.
3. Bed 3 crosses the alert line. The app says so out loud, shows a red banner and calls the medical officer (simulated). Say **"सुन लिया"** to acknowledge.

If you can't use a microphone, click any phrase under **Try saying** or type it into the box. The app treats it exactly as if it had been spoken. Switch the language to English for English commands.

Without Docker: `node server.js` (Node 20 or later; no npm install needed).

Tests: `npm test`. They cover the Hindi and English number parser and the partograph rules.

## What it does

| Say | What happens |
| --- | --- |
| "वाणी, बेड एक, धड़कन एक सौ चालीस, तीन कॉन्ट्रैक्शन चालीस सेकंड" | Reads it back with critical numbers digit by digit ("एक, चार, शून्य"), saves after "हाँ" |
| "नहीं", then "धड़कन एक सौ चार" | Fixes just that value and reads it back again |
| "वाणी, बेड तीन का हाल" | Speaks hours in labour, last exam, heart rate, alert status and next check |
| "वाणी, नया मरीज़ बेड चार, नाम अनीता, पहला बच्चा" | Admits a new woman and starts her chart |
| "वाणी, बेड तीन रेफर" | Opens a printable referral partograph with a WhatsApp share link |
| "वाणी, बेड एक, पिछला गलत, धड़कन एक सौ बत्तीस" | Corrects the last reading, recalculates the chart and keeps the old value in the audit log |
| "सुन लिया" | Acknowledges the open alert (works without the wake word) |

Everything also works in English: "Vaani, bed three, six centimetres, heart rate one thirty six".

**Safety design.** These choices matter more than the speech recognition:

- **No AI decides anything clinical.** Speech becomes numbers through a fixed, tested parser (`public/js/parser.js`, `public/js/numbers.js`). Alerts come from WHO partograph rules in plain code (`public/js/partograph.js`):
  - the alert line rises 1 cm per hour from the first reading of 4 cm or more
  - the action line runs 4 hours later
  - fetal heart rate below 110 or above 160
  - BP of 140/90 or higher
  - temperature of 38°C or higher
  - meconium in the fluid
- **Every reading is read back** before it's saved. Fetal heart rate and pulse are read digit by digit ("एक, चार, शून्य"), so sound-alike numbers such as सात (7) and साठ (60) can't slip through.
- **Impossible values are refused.** Examples are a fetal heart rate of 250, or dilatation lower than the last exam. The app asks again instead of saving.
- **No reply is never treated as yes.** After two silences a reading is saved but flagged amber as unconfirmed, and drawn dashed on the chart.
- **Wrong-bed guard.** If the nurse names a woman who is on a different bed, the app asks which bed she means.
- **The microphone pauses while the app speaks**, so it never hears itself.
- **Wake word "Vaani".** Ordinary labour-room conversation is ignored, and shown greyed out.
- **Audit log.** Every entry keeps the exact words heard, whether the nurse confirmed it, and what entered it.

**Reminders and escalation.** Each bed's checks follow the WHO schedule:

- fetal heart rate, contractions and pulse every 30 minutes
- temperature every 2 hours
- BP and vaginal exam every 4 hours

The app announces each check when it's due. Open alerts repeat every 2 minutes until acknowledged. The medical officer is called and texted when the alert or action line is crossed, or when any alert goes unacknowledged for 5 minutes. In this prototype the call and SMS are shown on screen; production would use a telephony API.

## Optional: Sarvam speech engine

The browser engine covers Hindi and English. For nurses who speak Odia, Tamil, Bengali or the other Indian languages Sarvam supports, set a key:

```bash
cp .env.example .env   # then put your key in SARVAM_API_KEY
docker compose up
```

Then choose **Sarvam** under **Speech engine**. Audio is sent to Sarvam `saaras:v4` in `translate` mode, which returns English text the same parser understands. Without a key, that option shows "SARVAM_API_KEY not set" and everything else works.

## How it's built

- **No dependencies.** Plain JavaScript modules in the browser and a Node standard-library server (`server.js`).
- **Voice in:** the Web Speech API (`hi-IN` / `en-IN`), or Sarvam through `/api/stt`.
- **Voice out:** the browser's `speechSynthesis`.
- **Storage:** ward data stays in the browser's localStorage. Nothing is sent to our server. Use **Reset demo** to restore the three sample women.

```
server.js              static files, /api/config, /api/stt (Sarvam proxy)
public/js/numbers.js   Hindi/English number words -> numbers ("एक सौ चालीस", "one forty", "ek chaar shunya")
public/js/parser.js    sentence -> {intent, bed, name, fields}
public/js/partograph.js  WHO alert/action lines, check schedule, validation
public/js/app.js       wake word, read-back/confirm conversation, reminders, escalation, UI
public/js/voice.js     speech recognition engines and speech output
public/js/chart.js     SVG partograph
test/                  node:test unit tests
```

Prototype only. Not a certified medical device.
