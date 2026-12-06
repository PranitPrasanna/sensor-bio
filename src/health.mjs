export const SOURCES = {
  heart: { title: 'American Heart Association · Heart rate', url: 'https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse' },
  oxygen: { title: 'MedlinePlus · Pulse oximetry', url: 'https://medlineplus.gov/lab-tests/pulse-oximetry/' }
};

export function evaluateReading({ metric, value, context = 'resting', symptoms = false }) {
  if (!['heart', 'oxygen'].includes(metric)) throw new Error('Choose a supported biometric.');
  if (!Number.isFinite(value) || (metric === 'heart' ? value < 20 || value > 250 : value < 50 || value > 100)) throw new Error('Enter a valid reading within the displayed range.');
  const source = SOURCES[metric];
  if (symptoms) return { severity: 'urgent', title: 'Get urgent medical help', summary: 'Chest pain, severe shortness of breath, fainting, or sudden severe dizziness need immediate attention, even if a reading seems typical.', steps: ['Call your local emergency number now. In the US, call 911.', 'Do not drive yourself. Ask someone nearby to stay with you.', 'Do not wait for another reading or for this app to update.'], source };
  if (metric === 'oxygen' && value <= 88) return { severity: 'urgent', title: 'Very low oxygen reading', summary: `Your oxygen reading is ${value}%. MedlinePlus recommends immediate medical attention at 88% or lower.`, steps: ['Seek immediate medical attention. Call your local emergency number if you have breathing difficulty, chest pain, confusion, or blue lips.', 'Do not delay care to troubleshoot your device.', 'Follow any emergency instructions in your clinician’s personal care plan.'], source };
  if (metric === 'oxygen' && value <= 92) return { severity: 'attention', title: 'Low blood oxygen', summary: `Your oxygen reading is ${value}%. Contact your healthcare provider promptly at 92% or lower.`, steps: ['Contact your healthcare provider promptly and share the reading and any symptoms.', 'While arranging advice, sit still, warm your hand, and check the sensor placement. Repeat the reading.', 'If breathing becomes difficult, you develop chest pain, or the reading drops to 88% or lower, seek immediate medical attention.'], source };
  if (metric === 'oxygen' && value < 95) return { severity: 'attention', title: 'Oxygen below the usual range', summary: `Your reading of ${value}% is below the usual 95–100% range. Altitude, conditions, and device accuracy can affect it.`, steps: ['Sit still, warm your hand, remove nail polish if practical, and check the sensor fit. Repeat the reading.', 'Contact your healthcare provider if it stays below your usual range or you feel unwell.', 'At 92% or lower, contact your provider promptly. At 88% or lower, seek immediate medical attention.'], source };
  if (metric === 'heart' && context === 'resting' && (value > 100 || value < 60)) return { severity: 'attention', title: value > 100 ? 'Resting heart rate is elevated' : 'Resting heart rate is low', summary: `Your resting reading is ${value} bpm. The usual adult resting range is 60–100 bpm; fitness, medicines, and your personal baseline matter.`, steps: ['Sit comfortably and rest quietly for a few minutes. Check your pulse or sensor fit and repeat the reading.', 'If this is new, persists, or differs from your usual resting pulse, contact your healthcare provider. Lower readings can be typical for trained athletes.', 'If you develop chest pain, shortness of breath, fainting, or sudden severe dizziness, call your local emergency number.'], source };
  return { severity: 'routine', title: context === 'active' && metric === 'heart' ? 'Activity reading recorded' : 'Reading recorded', summary: 'This reading does not trigger the app’s general adult alert rules. A reading alone cannot confirm that you are well.', steps: ['Keep track of your personal baseline and how you feel.', 'Follow your clinician’s advice and seek help for concerning symptoms, regardless of the reading.'], source };
}

export function validateReading(input) {
  const value = typeof input.value === 'string' && input.value.trim() === '' ? NaN : Number(input.value);
  const result = evaluateReading({ ...input, value });
  return { ...input, value, result };
}
