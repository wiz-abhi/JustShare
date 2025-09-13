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
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black text-white">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="flex items-center justify-center gap-3 mb-4">
            <div className="p-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-2xl">
              <Shield className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-5xl font-bold bg-gradient-to-r from-purple-400 via-pink-400 to-red-400 bg-clip-text text-transparent">
              CryptLink
            </h1>
          </div>
          <p className="text-xl text-gray-300 max-w-3xl mx-auto leading-relaxed">
            Military-grade encryption meets elegant design. Share files and messages with absolute privacy and zero-knowledge security.
          </p>
          <div className="flex items-center justify-center gap-6 mt-6 text-sm text-gray-400">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-yellow-400" />
              <span>Lightning Fast</span>
            </div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-green-400" />
              <span>End-to-End Encrypted</span>
            </div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-400" />
              <span>Zero Knowledge</span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        {currentView !== 'access' && (
          <div className="flex justify-center mb-12">
            <div className="flex bg-gray-800/50 rounded-2xl p-1 shadow-2xl border border-gray-700">
              <Button
                variant={currentView === 'create' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('create')}
                className={`rounded-xl transition-all duration-300 ${
                  currentView === 'create' 
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-lg' 
                    : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                }`}
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Share
              </Button>
              <Button
                variant={currentView === 'share' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('share')}
                className={`rounded-xl transition-all duration-300 ${
                  currentView === 'share' 
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-lg' 
                    : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                }`}
                disabled={!shareUrl}
              >
                <Share2 className="w-4 h-4 mr-2" />
                Share Link
              </Button>
            </div>
          </div>
        )}

        {/* Create Share View */}
        {currentView === 'create' && (
          <div className="max-w-6xl mx-auto">
            <Card className="bg-gray-800/30 border-gray-700 shadow-2xl backdrop-blur-sm">
              <CardHeader className="border-b border-gray-700">
                <CardTitle className="flex items-center gap-3 text-2xl">
                  <Upload className="w-6 h-6 text-purple-400" />
                  Create Secure Share
                </CardTitle>
              </CardHeader>
              <CardContent className="p-8 space-y-8">
                {/* Custom URL - Topmost */}
                <div>
                  <label className="block text-sm font-medium mb-3 text-gray-300">
                    <Globe className="w-4 h-4 inline mr-2" />
                    Custom Link
                  </label>
                  <div className="flex items-center bg-gray-900/50 rounded-xl border border-gray-600 focus-within:border-purple-400 transition-colors">
                    <span className="px-4 py-3 text-gray-400 border-r border-gray-600 bg-gray-800/50 rounded-l-xl">
                      {baseDomain.replace('https://', '').replace('http://', '')}/s/
                    </span>
                    <Input
                      placeholder="your-custom-link"
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''))}
                      className="border-0 bg-transparent text-white placeholder-gray-500 focus-visible:ring-0 rounded-l-none"
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-2">Create a memorable link that expires after the set time</p>
                </div>

                {/* Split Layout: Text (Left) + Files (Right) */}
                <div className="grid lg:grid-cols-2 gap-8">
                  {/* Left: Text Content */}
                  <div className="space-y-4">
                    <label className="block text-sm font-medium text-gray-300">
                      <FileText className="w-4 h-4 inline mr-2" />
                      Text Message
                    </label>
                    <Textarea
                      placeholder="Enter your secure message here..."
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      rows={8}
                      className="resize-none bg-gray-900/50 border-gray-600 text-white placeholder-gray-500 focus:border-purple-400 transition-colors"
                    />
                    <div className="text-xs text-gray-500">
                      Message will be encrypted before sending to server
                    </div>
                  </div>

                  {/* Right: File Upload */}
                  <div className="space-y-4">
                    <label className="block text-sm font-medium text-gray-300">
                      <Upload className="w-4 h-4 inline mr-2" />
                      Files (Max 5MB each)
                    </label>
                    <div className="border-2 border-dashed border-gray-600 rounded-xl p-8 text-center hover:border-purple-400 transition-colors bg-gray-900/20">
                      <input
                        type="file"
                        multiple
                        onChange={handleFileUpload}
                        className="hidden"
                        id="file-upload"
                      />
                      <label htmlFor="file-upload" className="cursor-pointer">
                        <div className="p-4 bg-gradient-to-r from-purple-500/20 to-pink-500/20 rounded-2xl w-fit mx-auto mb-4">
                          <Upload className="w-12 h-12 text-purple-400" />
                        </div>
                        <p className="text-lg font-medium text-gray-200 mb-2">Drop files here or click to browse</p>
                        <p className="text-sm text-gray-500">Supports all file types, encrypted before upload</p>
                      </label>
                    </div>
                    
                    {files.length > 0 && (
                      <div className="space-y-3 max-h-64 overflow-y-auto">
                        <p className="text-sm font-medium text-gray-300">Selected Files:</p>
                        {files.map((file, index) => (
                          <div key={index} className="flex items-center gap-3 p-4 bg-gray-900/50 rounded-lg border border-gray-700">
                            <div className="p-2 bg-blue-500/20 rounded-lg">
                              <FileText className="w-4 h-4 text-blue-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-200 truncate">{file.name}</p>
                              <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => removeFile(index)}
                              className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Options Row */}
                <div className="grid md:grid-cols-2 gap-6 pt-6 border-t border-gray-700">
                  <div>
                    <label className="block text-sm font-medium mb-3 text-gray-300">
                      <Lock className="w-4 h-4 inline mr-2" />
                      Password Protection (Optional)
                    </label>
                    <Input
                      type="password"
                      placeholder="Leave empty for link-only access"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="bg-gray-900/50 border-gray-600 text-white placeholder-gray-500 focus:border-purple-400"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium mb-3 text-gray-300">
                      <Clock className="w-4 h-4 inline mr-2" />
                      Auto-Delete After (Hours)
                    </label>
                    <Input
                      type="number"
                      min="1"
                      max="168"
                      value={ttlHours}
                      onChange={(e) => setTtlHours(parseInt(e.target.value) || 12)}
                      className="bg-gray-900/50 border-gray-600 text-white focus:border-purple-400"
                    />
                  </div>
                </div>

                {/* Progress */}
                {isCreating && (
                  <div className="space-y-3 p-6 bg-gray-900/50 rounded-xl border border-gray-600">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-300">Creating secure share...</span>
                      <span className="text-purple-400 font-medium">{Math.round(uploadProgress)}%</span>
                    </div>
                    <Progress value={uploadProgress} className="h-3 bg-gray-700" />
                  </div>
                )}

                {/* Create Button */}
                <Button
                  onClick={createShare}
                  disabled={isCreating || (files.length === 0 && !textContent.trim())}
                  className="w-full h-14 text-lg bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white font-semibold rounded-xl shadow-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  size="lg"
                >
                  {isCreating ? (
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Creating Encrypted Share...
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Shield className="w-5 h-5" />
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
          <div className="max-w-3xl mx-auto">
            <Card className="bg-gray-800/30 border-gray-700 shadow-2xl backdrop-blur-sm">
              <CardHeader className="text-center border-b border-gray-700">
                <div className="p-4 bg-gradient-to-r from-green-500/20 to-emerald-500/20 rounded-2xl w-fit mx-auto mb-4">
                  <Shield className="w-12 h-12 text-green-400" />
                </div>
                <CardTitle className="text-3xl text-green-400 mb-2">Share Created Successfully!</CardTitle>
                <p className="text-gray-400">Your encrypted share is ready to use</p>
              </CardHeader>
              <CardContent className="p-8 space-y-8">
                <div className="p-6 bg-gradient-to-r from-green-500/10 to-emerald-500/10 rounded-xl border border-green-500/30">
                  <p className="text-sm text-green-400 mb-3 font-medium">Your secure share link:</p>
                  <div className="flex items-center gap-3 p-4 bg-gray-900/50 rounded-lg border border-gray-600">
                    <code className="flex-1 text-sm text-gray-200 break-all">{shareUrl}</code>
                    <Button 
                      size="sm" 
                      onClick={() => copyToClipboard(shareUrl)}
                      className="bg-green-500/20 hover:bg-green-500/30 text-green-400 border-green-500/30"
                    >
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                
                <div className="grid md:grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center gap-3 p-4 bg-gray-900/30 rounded-lg">
                    <Shield className="w-5 h-5 text-blue-400" />
                    <span className="text-gray-300">End-to-end encrypted</span>
                  </div>
                  <div className="flex items-center gap-3 p-4 bg-gray-900/30 rounded-lg">
                    <Zap className="w-5 h-5 text-yellow-400" />
                    <span className="text-gray-300">Zero-knowledge server</span>
                  </div>
                  <div className="flex items-center gap-3 p-4 bg-gray-900/30 rounded-lg">
                    <Share2 className="w-5 h-5 text-purple-400" />
                    <span className="text-gray-300">Two-way sharing enabled</span>
                  </div>
                  <div className="flex items-center gap-3 p-4 bg-gray-900/30 rounded-lg">
                    <Clock className="w-5 h-5 text-red-400" />
                    <span className="text-gray-300">Auto-deletes in {ttlHours}h</span>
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
                  className="w-full h-12 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white font-semibold rounded-xl"
                >
                  Create Another Share
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Access Share View */}
        {currentView === 'access' && (
          <div className="max-w-5xl mx-auto">
            {!shareData ? (
              <Card className="bg-gray-800/30 border-gray-700 shadow-2xl backdrop-blur-sm">
                <CardContent className="p-12 text-center">
                  {isLoading ? (
                    <div>
                      <div className="w-16 h-16 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin mx-auto mb-6"></div>
                      <p className="text-xl text-gray-300">Loading encrypted share...</p>
                    </div>
                  ) : (
                    <p className="text-xl text-gray-300">Initializing...</p>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {shareData.hasPassword && !sessionKey && (
                  <Card className="bg-gray-800/30 border-gray-700 shadow-2xl backdrop-blur-sm">
                    <CardHeader className="text-center">
                      <div className="p-4 bg-gradient-to-r from-yellow-500/20 to-orange-500/20 rounded-2xl w-fit mx-auto mb-4">
                        <Lock className="w-12 h-12 text-yellow-400" />
                      </div>
                      <CardTitle className="text-2xl text-yellow-400">Password Required</CardTitle>
                      <p className="text-gray-400">This share is protected with a password</p>
                    </CardHeader>
                    <CardContent className="p-8 space-y-6">
                      <Input
                        type="password"
                        placeholder="Enter password to decrypt"
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && accessShare()}
                        className="h-12 text-lg bg-gray-900/50 border-gray-600 text-white placeholder-gray-500 focus:border-yellow-400"
                      />
                      <Button 
                        onClick={accessShare} 
                        disabled={isLoading} 
                        className="w-full h-12 bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 text-white font-semibold rounded-xl"
                      >
                        {isLoading ? 'Decrypting...' : 'Access Share'}
                      </Button>
                    </CardContent>
                  </Card>
                )}

                {sessionKey && (
                  <Card className="bg-gray-800/30 border-gray-700 shadow-2xl backdrop-blur-sm">
                    <CardHeader className="border-b border-gray-700">
                      <div className="flex items-center justify-between">
                        <CardTitle className="flex items-center gap-3 text-2xl">
                          <FileText className="w-6 h-6 text-purple-400" />
                          Shared Items ({items.length})
                        </CardTitle>
                        <Badge variant="outline" className="border-purple-400 text-purple-400">
                          {shareData.expiresAt ? `Expires ${new Date(shareData.expiresAt).toLocaleDateString()}` : 'No expiration'}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-8 space-y-6">
                      {items.length === 0 ? (
                        <div className="text-center py-12">
                          <div className="p-6 bg-gray-700/30 rounded-2xl w-fit mx-auto mb-6">
                            <FileText className="w-16 h-16 text-gray-500" />
                          </div>
                          <p className="text-xl text-gray-400 mb-2">No items in this share yet</p>
                          <p className="text-gray-500">Use the form below to add content</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {items.map((item) => (
                            <div key={item.itemId} className="p-6 bg-gray-900/30 rounded-xl border border-gray-700 hover:border-gray-600 transition-colors">
                              <div className="flex items-start justify-between">
                                <div className="flex items-start gap-4 flex-1">
                                  <div className="p-3 bg-blue-500/20 rounded-xl">
                                    <FileText className="w-6 h-6 text-blue-400" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-gray-200 mb-1">{item.filename}</h3>
                                    <p className="text-sm text-gray-400 mb-3">
                                      {formatFileSize(item.size)} • {new Date(item.createdAt).toLocaleDateString()}
                                    </p>
                                    {item.type === 'text' && (
                                      <div className="p-4 bg-gray-800/50 rounded-lg border border-gray-600 mt-3">
                                        <p className="text-gray-200 whitespace-pre-wrap">{item.content}</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 ml-4">
                                  {item.type === 'file' && (
                                    <Button 
                                      size="sm" 
                                      onClick={() => downloadFile(item)}
                                      className="bg-green-500/20 hover:bg-green-500/30 text-green-400"
                                    >
                                      <Download className="w-4 h-4" />
                                    </Button>
                                  )}
                                  <Button 
                                    size="sm" 
                                    variant="destructive" 
                                    onClick={() => deleteItem(item.itemId)}
                                    className="bg-red-500/20 hover:bg-red-500/30 text-red-400 border-red-500/30"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick Add Section */}
                      <div className="border-t border-gray-700 pt-6">
                        <h3 className="font-semibold text-gray-200 mb-4 flex items-center gap-2">
                          <Plus className="w-5 h-5 text-purple-400" />
                          Add to this share
                        </h3>
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="relative">
                            <Input
                              placeholder="Type a quick message and press Enter"
                              className="h-12 bg-gray-900/50 border-gray-600 text-white placeholder-gray-500 focus:border-purple-400 pr-12"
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
                            <FileText className="absolute right-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-500" />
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
                              className="w-full h-12 bg-gradient-to-r from-purple-500/20 to-pink-500/20 hover:from-purple-500/30 hover:to-pink-500/30 text-purple-400 border border-purple-500/30"
                            >
                              <Upload className="w-5 h-5 mr-2" />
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

        {/* Footer */}
        <footer className="mt-20 border-t border-gray-800 pt-12 pb-8">
          <div className="text-center space-y-6">
            <div className="flex items-center justify-center gap-3">
              <div className="p-2 bg-gradient-to-r from-purple-500/20 to-pink-500/20 rounded-xl">
                <Shield className="w-6 h-6 text-purple-400" />
              </div>
              <span className="text-2xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">
                CryptLink
              </span>
            </div>
            
            <div className="flex flex-wrap items-center justify-center gap-8 text-sm text-gray-400">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-green-400" />
                <span>AES-256 Encryption</span>
              </div>
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-yellow-400" />
                <span>PBKDF2 Key Derivation</span>
              </div>
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-400" />
                <span>Zero-Knowledge Architecture</span>
              </div>
            </div>
            
            <div className="text-sm text-gray-500 space-y-2">
              <p>All encryption happens in your browser. We never see your data.</p>
              <p className="text-xs">Powered by Web Crypto API • Built with Next.js</p>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}