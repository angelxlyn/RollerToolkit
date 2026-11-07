import type { VercelRequest, VercelResponse } from '@vercel/node'
import { GoogleGenerativeAI } from '@google/generative-ai'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { image, minerList } = req.body

  if (!image) {
    return res.status(400).json({ error: 'No image provided' })
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return res.status(500).json({ error: 'Gemini API key not configured' })
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const prompt = `You are an expert at identifying RollerCoin miners from screenshots.
    
Look at this image carefully, pixel by pixel, and identify which RollerCoin miner it shows.

Here is the complete list of known miners:
${minerList}

Instructions:
- Examine the image carefully for any miner character, item, or icon
- Match it to the closest miner name from the list above
- Return ONLY the exact miner name from the list, nothing else
- If you cannot identify it with confidence, return the closest match
- Do not include any explanation, just the miner name`

    const result = await model.generateContent([
      prompt,
      {
        inlineData: {
          mimeType: 'image/jpeg',
          data: image,
        },
      },
    ])

    const text = result.response.text().trim()

    return res.status(200).json({ name: text })
  } catch (error: any) {
    console.error('Gemini identify error:', error)
    return res.status(500).json({ error: error.message ?? 'AI identification failed' })
  }
}