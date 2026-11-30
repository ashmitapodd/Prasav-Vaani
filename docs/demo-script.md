# Prasav Vaani: 3-minute demo video script

**Setup before recording:**

- Run `docker compose up` and open <http://localhost:3000> in Chrome.
- Click **Reset demo**.
- Language: हिन्दी. Speaker volume up, so viewers hear the app talk.
- Record the screen with system audio and your microphone (QuickTime: File > New Screen Recording, with Options > Microphone set).
- Speak the Hindi lines yourself. If recognition misses a line, click the same phrase under **Try saying**. It does exactly the same thing.
- Keep the whole video under 3:00. Times below are targets.

---

**0:00 – 0:20 · The problem (talk over the dashboard)**

> "In India's government labour rooms, a nurse must chart every labour on the WHO partograph. It's the chart that warns when labour is stalling. But she takes those readings with sterile gloved hands, often alone at night with several women. So the chart gets filled in after the birth, if at all. One study found only 29% of deliveries were monitored with it. This is Prasav Vaani: the labour-room chart that listens."

**0:20 – 0:35 · The ward**

Point at the three bed cards.

> "Three women in labour. Green is on track. Amber means a check is due. Bed 3, Sunita, has been at 4 centimetres for over four hours."

Click **Start shift** and allow the mic. The app says "शिफ्ट शुरू। वाणी सुन रही है।" It may then announce a due check for bed 3, which is good: let it play.

**0:35 – 1:10 · A reading, hands-free (the core moment)**

Hold your hands up as if gloved and don't touch anything.

> Say: **"वाणी, बेड तीन, छह सेंटीमीटर, धड़कन एक सौ छत्तीस"**

The app reads back: "बेड 3, सुनीता। 6 सेंटीमीटर। धड़कन एक, तीन, छह। सही है?"

> Say: **"हाँ"**

The app says "दर्ज हो गया", then sounds a chime: **"बेड 3, सुनीता, अलर्ट लाइन पार। डॉक्टर को बुलाइए।"** The red banner appears and the medical officer call card fills in.

> "Six centimetres after four hours means she has crossed the WHO alert line. Prasav Vaani said it out loud, and it has already called and texted the medical officer with the facts: cervix, time and heart rate."

Point at the chart: the cross at 6 cm is to the right of the orange alert line.

> Say: **"सुन लिया"**. The banner clears.

**1:10 – 1:40 · Safety: it won't accept a wrong number**

> Say: **"वाणी, बेड दो, धड़कन दो सौ पचास"**

The app replies: "धड़कन 250? यह संभव नहीं लगता। फिर से बोलिए।"

> Say: **"एक सौ चार"**. It reads back "धड़कन एक, शून्य, चार". Say **"हाँ"**. The fetal-heart-rate-low alert is spoken.

> "Every number is read back digit by digit, so सात and साठ can't be confused. Impossible values are refused. And there's no AI guessing in the clinical path: speech becomes numbers through fixed rules, and alerts follow published WHO thresholds."

Say **"सुन लिया"**.

**1:40 – 2:05 · Ask, admit, refer**

> Say: **"वाणी, बेड तीन का हाल"**. It speaks her status and when the next check is due.

> Say: **"वाणी, नया मरीज़ बेड चार, नाम अनीता, पहला बच्चा"**, then **"हाँ"**. A new bed card appears.

> Say: **"वाणी, बेड तीन रेफर"**, then **"हाँ"**. The referral partograph opens.

> "When she's referred, the full chart goes with her: print it, or share it on WhatsApp."

Close the referral sheet.

**2:05 – 2:25 · It also works in English, and the record is honest**

Switch the language to English.

> Say: **"Vaani, bed one, heart rate one forty"**, then stay silent.

The app asks again, then says "Saved as unconfirmed with an amber flag."

> "Silence is never treated as yes. Unconfirmed readings are flagged, and the audit log keeps the exact words heard for every entry."

Scroll to the audit log.

**2:25 – 2:50 · Why voice, and what's next**

> "A labour room is a place where hands can't touch a screen. Voice isn't a feature here; it's the only way the chart gets filled in on time. It runs on one phone per labour room. Voice is free with the browser, or about one and a half rupees per delivery with Sarvam for 22 Indian languages. Next: test with real nurses, then a 3-month pilot in 10 health centres."

**2:50 – 3:00 · Close**

> "Prasav Vaani. Every labour, charted on time. Everything you saw runs with one command, docker compose up."

---

**Tips:**

- Record in a quiet room, with the laptop speaker on and not too loud, because the mic pauses while the app speaks.
- If Chrome's recognition drifts, speak a little slower, with a short pause after "वाणी".
- The app announces due checks by itself, for example for bed 1 about a minute after loading. Let it finish speaking before your next line, because the mic is paused while it talks.
- Upload to YouTube as **Unlisted** or Public, titled "Prasav Vaani: voice partograph for India's labour rooms (India Runs on Voice)".
