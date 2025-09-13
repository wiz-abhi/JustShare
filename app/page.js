'use client'

import { useState, useEffect } from 'react'
import { Upload, FileText, Lock, Clock, Copy, Download, Trash2, Edit3, Plus, Share2, Shield, Zap, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { CryptoManager } from '@/lib/encryption'

export default function App() {
  const [currentView, setCurrentView] = useState('create') // 'create', 'share', 'access'
  const [crypto] = useState(new CryptoManager())
  
  // Create share state
  const [files, setFiles] = useState([])
  const [textContent, setTextContent] = useState('')
  const [password, setPassword] = useState('')
  const [customSlug, setCustomSlug] = useState('')
  const [ttlHours, setTtlHours] = useState(12)
  const [isCreating, setIsCreating] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  
  // Access share state
  const [accessUrl, setAccessUrl] = useState('')
  const [accessPassword, setAccessPassword] = useState('')
  const [shareData, setShareData] = useState(null)
  const [items, setItems] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [sessionKey, setSessionKey] = useState(null)
  const [currentLinkId, setCurrentLinkId] = useState(null)
  
  // Progress and editing
  const [uploadProgress, setUploadProgress] = useState(0)
  const [editingItem, setEditingItem] = useState(null)

  // Get domain from environment or default to current domain
  const baseDomain = process.env.NEXT_PUBLIC_BASE_URL || window.location.origin

  useEffect(() => {
    // Check if we're on a share URL
    const path = window.location.pathname
    if (path.startsWith('/s/')) {
      const shareId = path.split('/s/')[1]
      setAccessUrl(shareId)
      setCurrentView('access')
      loadShare(shareId)
    }
  }, [])

  const handleFileUpload = (event) => {
    const selectedFiles = Array.from(event.target.files)
    const validFiles = selectedFiles.filter(file => file.size <= 5 * 1024 * 1024) // 5MB limit
    
    if (validFiles.length !== selectedFiles.length) {
      alert('Some files were too large (max 5MB) and were skipped')
    }
    
    setFiles(prev => [...prev, ...validFiles])
  }

  const removeFile = (index) => {
    setFiles(prev => prev.filter((_, i) => i !== index))
  }

  const createShare = async () => {
    if (files.length === 0 && !textContent.trim()) {
      alert('Please add at least one file or text content')
      return
    }

    setIsCreating(true)
    setUploadProgress(0)

    try {
      const linkId = crypto.generateId()
      const salt = crypto.generateSalt()
      
      // Create session key
      let key
      if (password) {
        key = await crypto.deriveKeyFromPassword(password, salt)
      } else {
        key = await crypto.deriveKeyFromLink(linkId, salt)
      }
      
      // Create share record
      const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000)
      
      const shareResponse = await fetch('/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkId,
          salt: Array.from(salt),
          hasPassword: !!password,
          expiresAt: expiresAt.toISOString(),
          customSlug: customSlug || null
        })
      })

      if (!shareResponse.ok) {
        const error = await shareResponse.json()
        throw new Error(error.error || 'Failed to create share')
      }

      const { shareUrl: generatedUrl } = await shareResponse.json()
      
      // Encrypt and upload files
      let completed = 0
      const totalItems = files.length + (textContent.trim() ? 1 : 0)
      
      for (const file of files) {
        const fileData = await file.arrayBuffer()
        const encrypted = await crypto.encrypt(new Uint8Array(fileData), key)
        
        await fetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            linkId,
            itemId: crypto.generateId(),
            encryptedData: crypto.arrayBufferToBase64(encrypted.data),
            iv: Array.from(encrypted.iv),
            type: 'file',
            filename: file.name,
            size: file.size
          })
        })
        
        completed++
        setUploadProgress((completed / totalItems) * 100)
      }
      
      // Add text content if provided
      if (textContent.trim()) {
        const encrypted = await crypto.encrypt(textContent, key)
        
        await fetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            linkId,
            itemId: crypto.generateId(),
            encryptedData: crypto.arrayBufferToBase64(encrypted.data),
            iv: Array.from(encrypted.iv),
            type: 'text',
            filename: 'Text Message',
            size: textContent.length
          })
        })
        
        completed++
        setUploadProgress(100)
      }
      
      const fullUrl = `${baseDomain}${generatedUrl}`
      setShareUrl(fullUrl)
      setCurrentView('share')
      
    } catch (error) {
      console.error('Error creating share:', error)
      alert('Failed to create share: ' + error.message)
    } finally {
      setIsCreating(false)
    }
  }

  const loadShare = async (shareId) => {
    setIsLoading(true)
    
    try {
      const response = await fetch(`/api/shares?id=${shareId}`)
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Share not found')
      }
      
      const data = await response.json()
      setShareData(data)
      setCurrentLinkId(data.linkId)
      
      if (!data.hasPassword) {
        // Auto-load items for password-less shares
        await loadItems(data.linkId, data.salt, shareId)
      }
      
    } catch (error) {
      console.error('Error loading share:', error)
      alert('Error: ' + error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const accessShare = async () => {
    if (shareData.hasPassword && !accessPassword) {
      alert('Password is required')
      return
    }
    
    await loadItems(shareData.linkId, shareData.salt, shareData.linkId, accessPassword)
  }

  const loadItems = async (linkId, salt, shareId, password = null) => {
    setIsLoading(true)
    
    try {
      // Derive session key
      let key
      if (password) {
        key = await crypto.deriveKeyFromPassword(password, new Uint8Array(salt))
      } else {
        key = await crypto.deriveKeyFromLink(shareId, new Uint8Array(salt))
      }
      
      setSessionKey(key)
      
      // Load encrypted items
      const response = await fetch(`/api/items?linkId=${linkId}`)
      const data = await response.json()
      
      // Decrypt items
      const decryptedItems = []
      for (const item of data.items) {
        try {
          const encryptedData = crypto.base64ToArrayBuffer(item.encryptedData)
          const decrypted = await crypto.decrypt(encryptedData, new Uint8Array(item.iv), key)
          
          decryptedItems.push({
            ...item,
            decryptedData: decrypted,
            content: item.type === 'text' ? new TextDecoder().decode(decrypted) : null
          })
        } catch (decryptError) {
          console.error('Failed to decrypt item:', decryptError)
        }
      }
      
      setItems(decryptedItems)
      
    } catch (error) {
      console.error('Error loading items:', error)
      alert('Failed to access share. Please check your password.')
    } finally {
      setIsLoading(false)
    }
  }

  const downloadFile = (item) => {
    const blob = new Blob([item.decryptedData])
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = item.filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const deleteItem = async (itemId) => {
    if (!confirm('Are you sure you want to delete this item?')) return
    
    try {
      await fetch(`/api/items?id=${itemId}`, { method: 'DELETE' })
      setItems(prev => prev.filter(item => item.itemId !== itemId))
    } catch (error) {
      console.error('Error deleting item:', error)
      alert('Failed to delete item')
    }
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    alert('Copied to clipboard!')
  }

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-black via-gray-900 to-black relative overflow-hidden">
      {/* Animated background texture */}
      <div className="absolute inset-0 opacity-30">
        <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-emerald-900/20 via-transparent to-amber-900/20"></div>
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-gradient-radial from-emerald-500/10 to-transparent rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-gradient-radial from-amber-500/10 to-transparent rounded-full blur-3xl animate-pulse delay-1000"></div>
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-full h-px bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent"></div>
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-px h-full bg-gradient-to-b from-transparent via-amber-500/20 to-transparent"></div>
      </div>

      <div className="container mx-auto px-4 py-8 relative z-10">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="flex items-center justify-center gap-4 mb-6">
            <div className="p-4 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-3xl shadow-2xl border border-emerald-400/30 backdrop-blur-sm">
              <Shield className="w-10 h-10 text-white drop-shadow-lg" />
            </div>
            <h1 className="text-6xl font-black bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-400 bg-clip-text text-transparent drop-shadow-2xl">
              CryptLink
            </h1>
          </div>
          <p className="text-2xl text-gray-100 max-w-4xl mx-auto leading-relaxed font-light">
            Military-grade encryption meets cutting-edge design. Share files and messages with absolute privacy and zero-knowledge security.
          </p>
          <div className="flex items-center justify-center gap-8 mt-8 text-sm">
            <div className="flex items-center gap-3 px-4 py-2 bg-black/40 rounded-full border border-amber-500/30 backdrop-blur-sm">
              <Zap className="w-5 h-5 text-amber-400" />
              <span className="text-amber-200 font-medium">Lightning Fast</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-2 bg-black/40 rounded-full border border-emerald-500/30 backdrop-blur-sm">
              <Shield className="w-5 h-5 text-emerald-400" />
              <span className="text-emerald-200 font-medium">End-to-End Encrypted</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-2 bg-black/40 rounded-full border border-teal-500/30 backdrop-blur-sm">
              <Globe className="w-5 h-5 text-teal-400" />
              <span className="text-teal-200 font-medium">Zero Knowledge</span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        {currentView !== 'access' && (
          <div className="flex justify-center mb-12">
            <div className="flex bg-black/60 rounded-3xl p-2 shadow-2xl border border-gray-700/50 backdrop-blur-lg">
              <Button
                variant={currentView === 'create' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('create')}
                className={`rounded-2xl px-8 py-3 font-semibold transition-all duration-500 ${
                  currentView === 'create' 
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-xl shadow-emerald-500/25 border border-emerald-400/30' 
                    : 'text-gray-300 hover:text-white hover:bg-gray-800/50 border border-transparent hover:border-gray-600/30'
                }`}
              >
                <Plus className="w-5 h-5 mr-2" />
                Create Share
              </Button>
              <Button
                variant={currentView === 'share' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('share')}
                className={`rounded-2xl px-8 py-3 font-semibold transition-all duration-500 ${
                  currentView === 'share' 
                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-xl shadow-amber-500/25 border border-amber-400/30' 
                    : 'text-gray-300 hover:text-white hover:bg-gray-800/50 border border-transparent hover:border-gray-600/30'
                }`}
                disabled={!shareUrl}
              >
                <Share2 className="w-5 h-5 mr-2" />
                Share Link
              </Button>
            </div>
          </div>
        )}

        {/* Create Share View */}
        {currentView === 'create' && (
          <div className="max-w-6xl mx-auto">
            <Card className="bg-black/60 border border-gray-700/50 shadow-2xl backdrop-blur-xl">
              <CardHeader className="border-b border-gray-700/50 bg-gradient-to-r from-black/40 to-gray-900/40">
                <CardTitle className="flex items-center gap-4 text-3xl font-bold text-gray-100">
                  <Upload className="w-8 h-8 text-emerald-400" />
                  Create Secure Share
                </CardTitle>
              </CardHeader>
              <CardContent className="p-10 space-y-10">
                {/* Custom URL - Topmost */}
                <div>
                  <label className="block text-lg font-semibold mb-4 text-gray-200">
                    <Globe className="w-6 h-6 inline mr-3 text-emerald-400" />
                    Custom Link
                  </label>
                  <div className="flex items-center bg-black/80 rounded-2xl border-2 border-gray-600/50 focus-within:border-emerald-400/50 transition-all duration-300 shadow-inner">
                    <span className="px-6 py-4 text-gray-300 border-r border-gray-600/50 bg-gradient-to-r from-gray-900/80 to-black/80 rounded-l-2xl font-mono">
                      {baseDomain.replace('https://', '').replace('http://', '')}/s/
                    </span>
                    <Input
                      placeholder="your-custom-link"
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''))}
                      className="border-0 bg-transparent text-white placeholder-gray-400 focus-visible:ring-0 rounded-l-none text-lg font-mono"
                    />
                  </div>
                  <p className="text-sm text-gray-400 mt-3 ml-1">Create a memorable link that auto-deletes after the set time</p>
                </div>

                {/* Split Layout: Text (Left) + Files (Right) */}
                <div className="grid lg:grid-cols-2 gap-10">
                  {/* Left: Text Content */}
                  <div className="space-y-5">
                    <label className="block text-lg font-semibold text-gray-200">
                      <FileText className="w-6 h-6 inline mr-3 text-teal-400" />
                      Text Message
                    </label>
                    <Textarea
                      placeholder="Enter your secure message here..."
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      rows={10}
                      className="resize-none bg-black/80 border-2 border-gray-600/50 text-white placeholder-gray-400 focus:border-teal-400/50 transition-all duration-300 rounded-2xl text-lg shadow-inner"
                    />
                    <div className="text-sm text-gray-400 bg-black/40 p-3 rounded-xl border border-gray-700/30">
                      🔒 Message will be encrypted using AES-256 before sending to server
                    </div>
                  </div>

                  {/* Right: File Upload */}
                  <div className="space-y-5">
                    <label className="block text-lg font-semibold text-gray-200">
                      <Upload className="w-6 h-6 inline mr-3 text-amber-400" />
                      Files (Max 5MB each)
                    </label>
                    <div className="border-3 border-dashed border-gray-600/50 rounded-2xl p-10 text-center hover:border-amber-400/50 transition-all duration-300 bg-gradient-to-br from-black/40 to-gray-900/40 backdrop-blur-sm">
                      <input
                        type="file"
                        multiple
                        onChange={handleFileUpload}
                        className="hidden"
                        id="file-upload"
                      />
                      <label htmlFor="file-upload" className="cursor-pointer">
                        <div className="p-6 bg-gradient-to-br from-amber-500/20 to-orange-500/20 rounded-3xl w-fit mx-auto mb-6 border border-amber-400/30">
                          <Upload className="w-16 h-16 text-amber-400" />
                        </div>
                        <p className="text-xl font-semibold text-gray-100 mb-3">Drop files here or click to browse</p>
                        <p className="text-gray-400">Supports all file types • Military-grade encryption</p>
                      </label>
                    </div>
                    
                    {files.length > 0 && (
                      <div className="space-y-4 max-h-80 overflow-y-auto custom-scrollbar">
                        <p className="text-lg font-semibold text-gray-200">Selected Files:</p>
                        {files.map((file, index) => (
                          <div key={index} className="flex items-center gap-4 p-5 bg-black/80 rounded-2xl border border-gray-700/50 backdrop-blur-sm hover:border-gray-600/50 transition-all duration-300">
                            <div className="p-3 bg-gradient-to-br from-blue-500/20 to-cyan-500/20 rounded-xl border border-blue-400/30">
                              <FileText className="w-6 h-6 text-blue-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-lg font-medium text-gray-100 truncate">{file.name}</p>
                              <p className="text-sm text-gray-400">{formatFileSize(file.size)}</p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => removeFile(index)}
                              className="text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl"
                            >
                              <Trash2 className="w-5 h-5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Options Row */}
                <div className="grid md:grid-cols-2 gap-8 pt-8 border-t border-gray-700/50">
                  <div>
                    <label className="block text-lg font-semibold mb-4 text-gray-200">
                      <Lock className="w-6 h-6 inline mr-3 text-cyan-400" />
                      Password Protection (Optional)
                    </label>
                    <Input
                      type="password"
                      placeholder="Leave empty for link-only access"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-14 text-lg bg-black/80 border-2 border-gray-600/50 text-white placeholder-gray-400 focus:border-cyan-400/50 rounded-2xl shadow-inner"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-lg font-semibold mb-4 text-gray-200">
                      <Clock className="w-6 h-6 inline mr-3 text-orange-400" />
                      Auto-Delete After (Hours)
                    </label>
                    <Input
                      type="number"
                      min="1"
                      max="168"
                      value={ttlHours}
                      onChange={(e) => setTtlHours(parseInt(e.target.value) || 12)}
                      className="h-14 text-lg bg-black/80 border-2 border-gray-600/50 text-white focus:border-orange-400/50 rounded-2xl shadow-inner"
                    />
                  </div>
                </div>

                {/* Progress */}
                {isCreating && (
                  <div className="space-y-4 p-8 bg-gradient-to-r from-black/60 to-gray-900/60 rounded-2xl border border-gray-600/50 backdrop-blur-sm">
                    <div className="flex justify-between text-lg">
                      <span className="text-gray-200 font-medium">Creating secure share...</span>
                      <span className="text-emerald-400 font-bold">{Math.round(uploadProgress)}%</span>
                    </div>
                    <Progress value={uploadProgress} className="h-4 bg-gray-800 rounded-full" />
                  </div>
                )}

                {/* Create Button */}
                <Button
                  onClick={createShare}
                  disabled={isCreating || (files.length === 0 && !textContent.trim())}
                  className="w-full h-16 text-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-600 hover:via-teal-600 hover:to-cyan-600 text-white font-bold rounded-2xl shadow-2xl shadow-emerald-500/25 border border-emerald-400/30 transition-all duration-500 disabled:opacity-50 disabled:cursor-not-allowed backdrop-blur-sm"
                  size="lg"
                >
                  {isCreating ? (
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 border-3 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Creating Encrypted Share...
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <Shield className="w-6 h-6" />
                      Create Secure Share
                    </div>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Share Link View */}
        {currentView === 'share' && shareUrl && (
          <div className="max-w-4xl mx-auto">
            <Card className="bg-black/60 border border-gray-700/50 shadow-2xl backdrop-blur-xl">
              <CardHeader className="text-center border-b border-gray-700/50 bg-gradient-to-r from-black/40 to-gray-900/40">
                <div className="p-6 bg-gradient-to-br from-emerald-500/20 to-green-500/20 rounded-3xl w-fit mx-auto mb-6 border border-emerald-400/30">
                  <Shield className="w-16 h-16 text-emerald-400" />
                </div>
                <CardTitle className="text-4xl text-emerald-400 mb-3 font-black">Share Created Successfully!</CardTitle>
                <p className="text-xl text-gray-300">Your encrypted share is ready to use</p>
              </CardHeader>
              <CardContent className="p-10 space-y-10">
                <div className="p-8 bg-gradient-to-r from-emerald-500/10 via-green-500/10 to-teal-500/10 rounded-2xl border-2 border-emerald-500/30 backdrop-blur-sm">
                  <p className="text-lg text-emerald-300 mb-4 font-semibold">Your secure share link:</p>
                  <div className="flex items-center gap-4 p-5 bg-black/80 rounded-2xl border border-gray-600/50 shadow-inner">
                    <code className="flex-1 text-lg text-gray-100 break-all font-mono">{shareUrl}</code>
                    <Button 
                      size="lg" 
                      onClick={() => copyToClipboard(shareUrl)}
                      className="bg-gradient-to-r from-emerald-500/20 to-green-500/20 hover:from-emerald-500/30 hover:to-green-500/30 text-emerald-300 border-2 border-emerald-500/30 rounded-xl backdrop-blur-sm"
                    >
                      <Copy className="w-5 h-5" />
                    </Button>
                  </div>
                </div>
                
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="flex items-center gap-4 p-6 bg-black/40 rounded-2xl border border-blue-500/30 backdrop-blur-sm">
                    <Shield className="w-8 h-8 text-blue-400" />
                    <span className="text-gray-200 text-lg font-medium">End-to-end encrypted</span>
                  </div>
                  <div className="flex items-center gap-4 p-6 bg-black/40 rounded-2xl border border-amber-500/30 backdrop-blur-sm">
                    <Zap className="w-8 h-8 text-amber-400" />
                    <span className="text-gray-200 text-lg font-medium">Zero-knowledge server</span>
                  </div>
                  <div className="flex items-center gap-4 p-6 bg-black/40 rounded-2xl border border-purple-500/30 backdrop-blur-sm">
                    <Share2 className="w-8 h-8 text-purple-400" />
                    <span className="text-gray-200 text-lg font-medium">Two-way sharing enabled</span>
                  </div>
                  <div className="flex items-center gap-4 p-6 bg-black/40 rounded-2xl border border-red-500/30 backdrop-blur-sm">
                    <Clock className="w-8 h-8 text-red-400" />
                    <span className="text-gray-200 text-lg font-medium">Auto-deletes in {ttlHours}h</span>
                  </div>
                </div>

                <Button
                  onClick={() => {
                    setFiles([])
                    setTextContent('')
                    setPassword('')
                    setCustomSlug('')
                    setShareUrl('')
                    setCurrentView('create')
                  }}
                  className="w-full h-14 text-xl bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 hover:from-amber-600 hover:via-orange-600 hover:to-red-600 text-white font-bold rounded-2xl shadow-2xl shadow-amber-500/25 border border-amber-400/30 backdrop-blur-sm"
                >
                  Create Another Share
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Access Share View */}
        {currentView === 'access' && (
          <div className="max-w-6xl mx-auto">
            {!shareData ? (
              <Card className="bg-black/60 border border-gray-700/50 shadow-2xl backdrop-blur-xl">
                <CardContent className="p-16 text-center">
                  {isLoading ? (
                    <div>
                      <div className="w-20 h-20 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mx-auto mb-8"></div>
                      <p className="text-2xl text-gray-200 font-semibold">Loading encrypted share...</p>
                    </div>
                  ) : (
                    <p className="text-2xl text-gray-200">Initializing...</p>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-8">
                {shareData.hasPassword && !sessionKey && (
                  <Card className="bg-black/60 border border-gray-700/50 shadow-2xl backdrop-blur-xl">
                    <CardHeader className="text-center bg-gradient-to-r from-black/40 to-gray-900/40">
                      <div className="p-6 bg-gradient-to-br from-amber-500/20 to-orange-500/20 rounded-3xl w-fit mx-auto mb-6 border border-amber-400/30">
                        <Lock className="w-16 h-16 text-amber-400" />
                      </div>
                      <CardTitle className="text-3xl text-amber-400 font-black">Password Required</CardTitle>
                      <p className="text-xl text-gray-300">This share is protected with a password</p>
                    </CardHeader>
                    <CardContent className="p-10 space-y-8">
                      <Input
                        type="password"
                        placeholder="Enter password to decrypt"
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && accessShare()}
                        className="h-16 text-xl bg-black/80 border-2 border-gray-600/50 text-white placeholder-gray-400 focus:border-amber-400/50 rounded-2xl shadow-inner"
                      />
                      <Button 
                        onClick={accessShare} 
                        disabled={isLoading} 
                        className="w-full h-16 text-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500 hover:from-amber-600 hover:via-yellow-600 hover:to-orange-600 text-white font-bold rounded-2xl shadow-2xl shadow-amber-500/25 border border-amber-400/30 backdrop-blur-sm"
                      >
                        {isLoading ? 'Decrypting...' : 'Access Share'}
                      </Button>
                    </CardContent>
                  </Card>
                )}

                {sessionKey && (
                  <Card className="bg-black/60 border border-gray-700/50 shadow-2xl backdrop-blur-xl">
                    <CardHeader className="border-b border-gray-700/50 bg-gradient-to-r from-black/40 to-gray-900/40">
                      <div className="flex items-center justify-between">
                        <CardTitle className="flex items-center gap-4 text-3xl font-bold text-gray-100">
                          <FileText className="w-8 h-8 text-teal-400" />
                          Shared Items ({items.length})
                        </CardTitle>
                        <Badge variant="outline" className="border-2 border-teal-400/50 text-teal-300 text-lg px-4 py-2 bg-black/40 backdrop-blur-sm">
                          {shareData.expiresAt ? `Expires ${new Date(shareData.expiresAt).toLocaleDateString()}` : 'No expiration'}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-10 space-y-8">
                      {items.length === 0 ? (
                        <div className="text-center py-16">
                          <div className="p-8 bg-gray-700/20 rounded-3xl w-fit mx-auto mb-8 border border-gray-600/30">
                            <FileText className="w-20 h-20 text-gray-500" />
                          </div>
                          <p className="text-2xl text-gray-300 mb-3 font-semibold">No items in this share yet</p>
                          <p className="text-gray-500 text-lg">Use the form below to add content</p>
                        </div>
                      ) : (
                        <div className="space-y-6">
                          {items.map((item) => (
                            <div key={item.itemId} className="p-8 bg-black/40 rounded-2xl border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300 backdrop-blur-sm">
                              <div className="flex items-start justify-between">
                                <div className="flex items-start gap-6 flex-1">
                                  <div className="p-4 bg-gradient-to-br from-blue-500/20 to-cyan-500/20 rounded-2xl border border-blue-400/30">
                                    <FileText className="w-8 h-8 text-blue-400" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <h3 className="text-xl font-bold text-gray-100 mb-2">{item.filename}</h3>
                                    <p className="text-gray-400 mb-4 text-lg">
                                      {formatFileSize(item.size)} • {new Date(item.createdAt).toLocaleDateString()}
                                    </p>
                                    {item.type === 'text' && (
                                      <div className="p-6 bg-black/60 rounded-2xl border border-gray-600/50 mt-4 backdrop-blur-sm">
                                        <p className="text-gray-100 whitespace-pre-wrap text-lg leading-relaxed">{item.content}</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3 ml-6">
                                  {item.type === 'file' && (
                                    <Button 
                                      size="lg" 
                                      onClick={() => downloadFile(item)}
                                      className="bg-gradient-to-r from-emerald-500/20 to-green-500/20 hover:from-emerald-500/30 hover:to-green-500/30 text-emerald-300 border-2 border-emerald-500/30 rounded-xl backdrop-blur-sm"
                                    >
                                      <Download className="w-5 h-5" />
                                    </Button>
                                  )}
                                  <Button 
                                    size="lg" 
                                    variant="destructive" 
                                    onClick={() => deleteItem(item.itemId)}
                                    className="bg-gradient-to-r from-red-500/20 to-rose-500/20 hover:from-red-500/30 hover:to-rose-500/30 text-red-300 border-2 border-red-500/30 rounded-xl backdrop-blur-sm"
                                  >
                                    <Trash2 className="w-5 h-5" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick Add Section */}
                      <div className="border-t-2 border-gray-700/50 pt-8">
                        <h3 className="text-2xl font-bold text-gray-100 mb-6 flex items-center gap-3">
                          <Plus className="w-7 h-7 text-emerald-400" />
                          Add to this share
                        </h3>
                        <div className="grid md:grid-cols-2 gap-6">
                          <div className="relative">
                            <Input
                              placeholder="Type a quick message and press Enter"
                              className="h-16 text-lg bg-black/80 border-2 border-gray-600/50 text-white placeholder-gray-400 focus:border-teal-400/50 pr-16 rounded-2xl shadow-inner"
                              onKeyPress={async (e) => {
                                if (e.key === 'Enter' && e.target.value.trim()) {
                                  const encrypted = await crypto.encrypt(e.target.value, sessionKey)
                                  await fetch('/api/items', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      linkId: currentLinkId,
                                      itemId: crypto.generateId(),
                                      encryptedData: crypto.arrayBufferToBase64(encrypted.data),
                                      iv: Array.from(encrypted.iv),
                                      type: 'text',
                                      filename: 'Quick Message',
                                      size: e.target.value.length
                                    })
                                  })
                                  e.target.value = ''
                                  loadItems(currentLinkId, shareData.salt, accessUrl, accessPassword)
                                }
                              }}
                            />
                            <FileText className="absolute right-6 top-1/2 transform -translate-y-1/2 w-6 h-6 text-gray-500" />
                          </div>
                          
                          <div className="relative">
                            <input
                              type="file"
                              className="hidden"
                              id="quick-upload"
                              onChange={async (e) => {
                                const file = e.target.files[0]
                                if (file && file.size <= 5 * 1024 * 1024) {
                                  const fileData = await file.arrayBuffer()
                                  const encrypted = await crypto.encrypt(new Uint8Array(fileData), sessionKey)
                                  await fetch('/api/items', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      linkId: currentLinkId,
                                      itemId: crypto.generateId(),
                                      encryptedData: crypto.arrayBufferToBase64(encrypted.data),
                                      iv: Array.from(encrypted.iv),
                                      type: 'file',
                                      filename: file.name,
                                      size: file.size
                                    })
                                  })
                                  loadItems(currentLinkId, shareData.salt, accessUrl, accessPassword)
                                  e.target.value = ''
                                }
                              }}
                            />
                            <Button 
                              onClick={() => document.getElementById('quick-upload').click()}
                              className="w-full h-16 text-lg bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-red-500/20 hover:from-amber-500/30 hover:via-orange-500/30 hover:to-red-500/30 text-amber-300 border-2 border-amber-500/30 rounded-2xl backdrop-blur-sm"
                            >
                              <Upload className="w-6 h-6 mr-3" />
                              Upload File
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </div>
        )}

        {/* Enhanced Footer */}
        <footer className="mt-24 border-t-2 border-gray-800/50 pt-16 pb-12">
          <div className="text-center space-y-8">
            <div className="flex items-center justify-center gap-4">
              <div className="p-4 bg-gradient-to-br from-emerald-500/20 to-teal-600/20 rounded-3xl border border-emerald-400/30 backdrop-blur-sm">
                <Shield className="w-8 h-8 text-emerald-400" />
              </div>
              <span className="text-4xl font-black bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-400 bg-clip-text text-transparent">
                CryptLink
              </span>
            </div>
            
            <div className="flex flex-wrap items-center justify-center gap-8">
              <div className="flex items-center gap-3 px-6 py-3 bg-black/40 rounded-full border border-emerald-500/30 backdrop-blur-sm">
                <Shield className="w-6 h-6 text-emerald-400" />
                <span className="text-emerald-200 font-semibold text-lg">AES-256 Encryption</span>
              </div>
              <div className="flex items-center gap-3 px-6 py-3 bg-black/40 rounded-full border border-amber-500/30 backdrop-blur-sm">
                <Zap className="w-6 h-6 text-amber-400" />
                <span className="text-amber-200 font-semibold text-lg">PBKDF2 Key Derivation</span>
              </div>
              <div className="flex items-center gap-3 px-6 py-3 bg-black/40 rounded-full border border-teal-500/30 backdrop-blur-sm">
                <Globe className="w-6 h-6 text-teal-400" />
                <span className="text-teal-200 font-semibold text-lg">Zero-Knowledge Architecture</span>
              </div>
            </div>
            
            <div className="text-lg text-gray-300 space-y-3 max-w-3xl mx-auto">
              <p className="font-semibold">All encryption happens in your browser. We never see your data.</p>
              <p className="text-gray-400">Powered by Web Crypto API • Built with Next.js • Military-Grade Security</p>
            </div>
          </div>
        </footer>
      </div>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(31, 41, 55, 0.3);
          border-radius: 4px;
        }
        
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(16, 185, 129, 0.5);
          border-radius: 4px;
        }
        
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(16, 185, 129, 0.7);
        }
      `}</style>
    </div>
  )
}