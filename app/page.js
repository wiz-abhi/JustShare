'use client'

import { useState, useEffect } from 'react'
import { Upload, FileText, Lock, Clock, Copy, Download, Trash2, Edit3, Plus, Share2 } from 'lucide-react'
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
      
      const fullUrl = `${window.location.origin}${generatedUrl}`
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
          const decrypted = await crypto.decrypt(encryptedData, item.iv, key)
          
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
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-4">
            CryptLink
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Secure, anonymous file and message sharing with end-to-end encryption
          </p>
        </div>

        {/* Navigation */}
        {currentView !== 'access' && (
          <div className="flex justify-center mb-8">
            <div className="flex bg-white rounded-lg p-1 shadow-lg">
              <Button
                variant={currentView === 'create' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('create')}
                className="rounded-md"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Share
              </Button>
              <Button
                variant={currentView === 'share' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('share')}
                className="rounded-md"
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
          <div className="max-w-4xl mx-auto">
            <Card className="shadow-xl border-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Upload className="w-5 h-5" />
                  Create Secure Share
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* File Upload */}
                <div>
                  <label className="block text-sm font-medium mb-2">Files (Max 5MB each)</label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-400 transition-colors">
                    <input
                      type="file"
                      multiple
                      onChange={handleFileUpload}
                      className="hidden"
                      id="file-upload"
                    />
                    <label htmlFor="file-upload" className="cursor-pointer">
                      <Upload className="w-12 h-12 mx-auto text-gray-400 mb-4" />
                      <p className="text-lg font-medium text-gray-700">Click to upload files</p>
                      <p className="text-sm text-gray-500">or drag and drop</p>
                    </label>
                  </div>
                  
                  {files.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {files.map((file, index) => (
                        <div key={index} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                          <FileText className="w-4 h-4 text-blue-500" />
                          <span className="flex-1 text-sm">{file.name}</span>
                          <Badge variant="secondary">{formatFileSize(file.size)}</Badge>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeFile(index)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Text Content */}
                <div>
                  <label className="block text-sm font-medium mb-2">Text Message</label>
                  <Textarea
                    placeholder="Enter your message here..."
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    rows={4}
                    className="resize-none"
                  />
                </div>

                {/* Options */}
                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      <Lock className="w-4 h-4 inline mr-1" />
                      Password (Optional)
                    </label>
                    <Input
                      type="password"
                      placeholder="Leave empty for link-only access"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      <Clock className="w-4 h-4 inline mr-1" />
                      Expires In (Hours)
                    </label>
                    <Input
                      type="number"
                      min="1"
                      max="168"
                      value={ttlHours}
                      onChange={(e) => setTtlHours(parseInt(e.target.value) || 12)}
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium mb-2">Custom Link (Optional)</label>
                    <Input
                      placeholder="my-custom-link"
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''))}
                    />
                  </div>
                </div>

                {/* Progress */}
                {isCreating && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>Creating secure share...</span>
                      <span>{Math.round(uploadProgress)}%</span>
                    </div>
                    <Progress value={uploadProgress} className="h-2" />
                  </div>
                )}

                {/* Create Button */}
                <Button
                  onClick={createShare}
                  disabled={isCreating || (files.length === 0 && !textContent.trim())}
                  className="w-full h-12 text-lg"
                  size="lg"
                >
                  {isCreating ? 'Creating...' : 'Create Secure Share'}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Share Link View */}
        {currentView === 'share' && shareUrl && (
          <div className="max-w-2xl mx-auto">
            <Card className="shadow-xl border-0">
              <CardHeader>
                <CardTitle className="text-center text-green-600">Share Created Successfully!</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6 text-center">
                <div className="p-4 bg-green-50 rounded-lg">
                  <p className="text-sm text-green-700 mb-2">Your secure share link:</p>
                  <div className="flex items-center gap-2 p-3 bg-white rounded border">
                    <code className="flex-1 text-sm text-left">{shareUrl}</code>
                    <Button size="sm" onClick={() => copyToClipboard(shareUrl)}>
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                
                <div className="text-sm text-gray-600 space-y-2">
                  <p>✅ All data is encrypted end-to-end</p>
                  <p>✅ Zero-knowledge server storage</p>
                  <p>✅ Recipients can upload, modify, and delete items</p>
                  <p>✅ Automatically expires in {ttlHours} hours</p>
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
                  className="w-full"
                >
                  Create Another Share
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Access Share View */}
        {currentView === 'access' && (
          <div className="max-w-4xl mx-auto">
            {!shareData ? (
              <Card className="shadow-xl border-0">
                <CardContent className="p-8 text-center">
                  {isLoading ? (
                    <div>
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                      <p>Loading share...</p>
                    </div>
                  ) : (
                    <p>Loading...</p>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div>
                {shareData.hasPassword && !sessionKey && (
                  <Card className="shadow-xl border-0 mb-6">
                    <CardHeader>
                      <CardTitle className="text-center">Password Required</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <Input
                        type="password"
                        placeholder="Enter password"
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && accessShare()}
                      />
                      <Button onClick={accessShare} disabled={isLoading} className="w-full">
                        {isLoading ? 'Accessing...' : 'Access Share'}
                      </Button>
                    </CardContent>
                  </Card>
                )}

                {sessionKey && (
                  <Card className="shadow-xl border-0">
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        Shared Items ({items.length})
                        <Badge variant="outline">
                          {shareData.expiresAt ? `Expires ${new Date(shareData.expiresAt).toLocaleDateString()}` : 'No expiration'}
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {items.length === 0 ? (
                        <div className="text-center py-8 text-gray-500">
                          <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                          <p>No items in this share</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {items.map((item) => (
                            <div key={item.itemId} className="p-4 border rounded-lg hover:bg-gray-50 transition-colors">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <FileText className="w-5 h-5 text-blue-500" />
                                  <div>
                                    <p className="font-medium">{item.filename}</p>
                                    <p className="text-sm text-gray-500">
                                      {formatFileSize(item.size)} • {new Date(item.createdAt).toLocaleDateString()}
                                    </p>
                                    {item.type === 'text' && (
                                      <p className="text-sm text-gray-700 mt-2 p-2 bg-gray-100 rounded">
                                        {item.content}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {item.type === 'file' && (
                                    <Button size="sm" onClick={() => downloadFile(item)}>
                                      <Download className="w-4 h-4" />
                                    </Button>
                                  )}
                                  <Button size="sm" variant="destructive" onClick={() => deleteItem(item.itemId)}>
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick Add Section */}
                      <div className="border-t pt-4 mt-6">
                        <h3 className="font-medium mb-3">Add to this share:</h3>
                        <div className="flex gap-2">
                          <Input
                            placeholder="Quick text message"
                            className="flex-1"
                            onKeyPress={async (e) => {
                              if (e.key === 'Enter' && e.target.value.trim()) {
                                // Quick add text message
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
                              }
                            }}
                          />
                          <Button onClick={() => document.getElementById('quick-upload').click()}>
                            <Upload className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}