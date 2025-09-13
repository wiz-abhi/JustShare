'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'
import App from '../../page'

export default function SharePage() {
  const params = useParams()
  
  useEffect(() => {
    // This will be handled by the main App component
    // which checks the URL path on mount
  }, [])

  return <App />
}