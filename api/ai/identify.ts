import type { VercelRequest, VercelResponse } from '@vercel/node'
import { GoogleGenerativeAI } from '@google/generative-ai'

// gemini-1.5-* models have been retired by Google; override with GEMINI_MODEL if needed
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash'

const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_IMAGE_BASE64 = 4 * 1024 * 1024 // ~3 MB image (Vercel's request limit is 4.5 MB)
const MAX_MINER_LIST = 60_000

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { image, minerList, mimeType } = req.body ?? {}

  if (!image || typeof image !== 'string') {
    return res.status(400).json({ error: 'No image provided' })
  }
  if (image.length > MAX_IMAGE_BASE64) {
    return res.status(413).json({ error: 'Image is too large. Please use a screenshot under 3 MB.' })
  }
  if (typeof minerList !== 'string' || !minerList.trim()) {
    return res.status(400).json({ error: 'Miner list is required' })
  }

  const safeMime = ALLOWED_MIME.includes(mimeType) ? mimeType : 'image/jpeg'
  const safeList = minerList.slice(0, MAX_MINER_LIST)

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return res.status(500).json({ error: 'Gemini API key not configured' })
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: MODEL })

    const prompt = `You are an expert at identifying RollerCoin miners from screenshots.

Look at this image carefully and identify which RollerCoin miner it shows.

Here is the complete list of known miners:
${safeList}

Instructions:
- Examine the image carefully for any miner character, item, or icon
- Match it to the closest miner name from the list above
- Return ONLY the exact miner name from the list, nothing else
- If you cannot identify it with confidence, return the closest match
- Do not include any explanation, just the miner name`

    const result = await model.generateContent([
      prompt,
      { inlineData: { mimeType: safeMime, data: image } },
    ])

    const text = result.response.text().trim()
    return res.status(200).json({ name: text })
  } catch (error: any) {
    console.error('Gemini identify error:', error)
    return res.status(500).json({ error: 'AI identification failed. Please try again.' })
  }
}
