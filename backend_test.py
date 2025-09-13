#!/usr/bin/env python3
"""
CryptLink Backend API Test Suite
Tests all backend endpoints for the secure file sharing application
"""

import requests
import json
import base64
import uuid
from datetime import datetime, timedelta
import os
import sys

# Get base URL from environment
BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://cryptlink.preview.emergentagent.com')
API_BASE = f"{BASE_URL}/api"

class CryptLinkTester:
    def __init__(self):
        self.test_results = []
        self.created_shares = []
        self.created_items = []
        
    def log_result(self, test_name, success, message, details=None):
        """Log test result"""
        result = {
            'test': test_name,
            'success': success,
            'message': message,
            'details': details or {}
        }
        self.test_results.append(result)
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status}: {test_name} - {message}")
        if details:
            print(f"   Details: {details}")
    
    def generate_test_data(self):
        """Generate test data for shares and items"""
        return {
            'linkId': str(uuid.uuid4()),
            'salt': list(range(16)),  # Mock salt as array of 16 bytes
            'iv': list(range(12)),    # Mock IV as array of 12 bytes
            'encryptedData': base64.b64encode(b"test encrypted data").decode(),
            'customSlug': f"test-{uuid.uuid4().hex[:8]}",
            'password': 'testpassword123'
        }
    
    def test_share_creation_basic(self):
        """Test basic share creation without password"""
        test_data = self.generate_test_data()
        
        payload = {
            'linkId': test_data['linkId'],
            'salt': test_data['salt'],
            'hasPassword': False,
            'expiresAt': (datetime.now() + timedelta(hours=12)).isoformat(),
            'customSlug': None
        }
        
        try:
            response = requests.post(f"{API_BASE}/shares", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('linkId') == test_data['linkId']:
                    self.created_shares.append(test_data['linkId'])
                    self.log_result("Share Creation (Basic)", True, "Successfully created share without password")
                    return True
                else:
                    self.log_result("Share Creation (Basic)", False, "Invalid response format", data)
            else:
                self.log_result("Share Creation (Basic)", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Share Creation (Basic)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_share_creation_with_password(self):
        """Test share creation with password"""
        test_data = self.generate_test_data()
        
        payload = {
            'linkId': test_data['linkId'],
            'salt': test_data['salt'],
            'hasPassword': True,
            'expiresAt': (datetime.now() + timedelta(hours=24)).isoformat(),
            'customSlug': None
        }
        
        try:
            response = requests.post(f"{API_BASE}/shares", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('linkId') == test_data['linkId']:
                    self.created_shares.append(test_data['linkId'])
                    self.log_result("Share Creation (Password)", True, "Successfully created password-protected share")
                    return True
                else:
                    self.log_result("Share Creation (Password)", False, "Invalid response format", data)
            else:
                self.log_result("Share Creation (Password)", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Share Creation (Password)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_share_creation_custom_slug(self):
        """Test share creation with custom slug"""
        test_data = self.generate_test_data()
        
        payload = {
            'linkId': test_data['linkId'],
            'salt': test_data['salt'],
            'hasPassword': False,
            'expiresAt': (datetime.now() + timedelta(hours=6)).isoformat(),
            'customSlug': test_data['customSlug']
        }
        
        try:
            response = requests.post(f"{API_BASE}/shares", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and test_data['customSlug'] in data.get('shareUrl', ''):
                    self.created_shares.append(test_data['linkId'])
                    self.log_result("Share Creation (Custom Slug)", True, f"Successfully created share with custom slug: {test_data['customSlug']}")
                    return test_data['customSlug']
                else:
                    self.log_result("Share Creation (Custom Slug)", False, "Invalid response format", data)
            else:
                self.log_result("Share Creation (Custom Slug)", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Share Creation (Custom Slug)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_duplicate_custom_slug(self):
        """Test duplicate custom slug handling"""
        # First create a share with custom slug
        custom_slug = self.test_share_creation_custom_slug()
        if not custom_slug:
            self.log_result("Duplicate Custom Slug", False, "Failed to create initial share with custom slug")
            return False
        
        # Try to create another share with same slug
        test_data = self.generate_test_data()
        payload = {
            'linkId': test_data['linkId'],
            'salt': test_data['salt'],
            'hasPassword': False,
            'expiresAt': (datetime.now() + timedelta(hours=6)).isoformat(),
            'customSlug': custom_slug
        }
        
        try:
            response = requests.post(f"{API_BASE}/shares", json=payload, timeout=10)
            
            if response.status_code == 400:
                data = response.json()
                if 'already exists' in data.get('error', '').lower():
                    self.log_result("Duplicate Custom Slug", True, "Correctly rejected duplicate custom slug")
                    return True
                else:
                    self.log_result("Duplicate Custom Slug", False, "Wrong error message", data)
            else:
                self.log_result("Duplicate Custom Slug", False, f"Expected 400, got {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Duplicate Custom Slug", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_share_access_by_linkid(self):
        """Test accessing share by linkId"""
        if not self.created_shares:
            self.log_result("Share Access (LinkId)", False, "No shares available for testing")
            return False
        
        link_id = self.created_shares[0]
        
        try:
            response = requests.get(f"{API_BASE}/shares?id={link_id}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('linkId') == link_id and 'salt' in data:
                    self.log_result("Share Access (LinkId)", True, "Successfully accessed share by linkId")
                    return True
                else:
                    self.log_result("Share Access (LinkId)", False, "Invalid response format", data)
            else:
                self.log_result("Share Access (LinkId)", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Share Access (LinkId)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_share_access_nonexistent(self):
        """Test accessing non-existent share"""
        fake_id = str(uuid.uuid4())
        
        try:
            response = requests.get(f"{API_BASE}/shares?id={fake_id}", timeout=10)
            
            if response.status_code == 404:
                data = response.json()
                if 'not found' in data.get('error', '').lower():
                    self.log_result("Share Access (Non-existent)", True, "Correctly returned 404 for non-existent share")
                    return True
                else:
                    self.log_result("Share Access (Non-existent)", False, "Wrong error message", data)
            else:
                self.log_result("Share Access (Non-existent)", False, f"Expected 404, got {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Share Access (Non-existent)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_creation(self):
        """Test creating encrypted items"""
        if not self.created_shares:
            self.log_result("Item Creation", False, "No shares available for testing")
            return False
        
        test_data = self.generate_test_data()
        link_id = self.created_shares[0]
        item_id = str(uuid.uuid4())
        
        payload = {
            'linkId': link_id,
            'itemId': item_id,
            'encryptedData': test_data['encryptedData'],
            'iv': test_data['iv'],
            'type': 'text',
            'filename': 'Test Message',
            'size': 100
        }
        
        try:
            response = requests.post(f"{API_BASE}/items", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('itemId') == item_id:
                    self.created_items.append(item_id)
                    self.log_result("Item Creation", True, "Successfully created encrypted item")
                    return True
                else:
                    self.log_result("Item Creation", False, "Invalid response format", data)
            else:
                self.log_result("Item Creation", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Creation", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_creation_file(self):
        """Test creating file items"""
        if not self.created_shares:
            self.log_result("Item Creation (File)", False, "No shares available for testing")
            return False
        
        test_data = self.generate_test_data()
        link_id = self.created_shares[0]
        item_id = str(uuid.uuid4())
        
        # Simulate larger encrypted file data
        file_data = base64.b64encode(b"This is test file content" * 100).decode()
        
        payload = {
            'linkId': link_id,
            'itemId': item_id,
            'encryptedData': file_data,
            'iv': test_data['iv'],
            'type': 'file',
            'filename': 'test-document.txt',
            'size': 2500
        }
        
        try:
            response = requests.post(f"{API_BASE}/items", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('itemId') == item_id:
                    self.created_items.append(item_id)
                    self.log_result("Item Creation (File)", True, "Successfully created encrypted file item")
                    return True
                else:
                    self.log_result("Item Creation (File)", False, "Invalid response format", data)
            else:
                self.log_result("Item Creation (File)", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Creation (File)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_retrieval(self):
        """Test retrieving items for a share"""
        if not self.created_shares:
            self.log_result("Item Retrieval", False, "No shares available for testing")
            return False
        
        link_id = self.created_shares[0]
        
        try:
            response = requests.get(f"{API_BASE}/items?linkId={link_id}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if 'items' in data and isinstance(data['items'], list):
                    items = data['items']
                    self.log_result("Item Retrieval", True, f"Successfully retrieved {len(items)} items")
                    
                    # Verify item structure
                    if items:
                        item = items[0]
                        required_fields = ['itemId', 'encryptedData', 'iv', 'type', 'filename', 'size']
                        missing_fields = [field for field in required_fields if field not in item]
                        if missing_fields:
                            self.log_result("Item Structure", False, f"Missing fields: {missing_fields}")
                        else:
                            self.log_result("Item Structure", True, "Item has all required fields")
                    
                    return True
                else:
                    self.log_result("Item Retrieval", False, "Invalid response format", data)
            else:
                self.log_result("Item Retrieval", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Retrieval", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_update(self):
        """Test updating encrypted items"""
        if not self.created_items:
            self.log_result("Item Update", False, "No items available for testing")
            return False
        
        item_id = self.created_items[0]
        test_data = self.generate_test_data()
        
        payload = {
            'itemId': item_id,
            'encryptedData': base64.b64encode(b"updated encrypted content").decode(),
            'iv': test_data['iv']
        }
        
        try:
            response = requests.put(f"{API_BASE}/items", json=payload, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success'):
                    self.log_result("Item Update", True, "Successfully updated encrypted item")
                    return True
                else:
                    self.log_result("Item Update", False, "Invalid response format", data)
            else:
                self.log_result("Item Update", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Update", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_deletion(self):
        """Test deleting items"""
        if not self.created_items:
            self.log_result("Item Deletion", False, "No items available for testing")
            return False
        
        item_id = self.created_items[-1]  # Use last created item
        
        try:
            response = requests.delete(f"{API_BASE}/items?id={item_id}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success'):
                    self.log_result("Item Deletion", True, "Successfully deleted item")
                    self.created_items.remove(item_id)
                    return True
                else:
                    self.log_result("Item Deletion", False, "Invalid response format", data)
            else:
                self.log_result("Item Deletion", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Deletion", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_item_deletion_nonexistent(self):
        """Test deleting non-existent item"""
        fake_id = str(uuid.uuid4())
        
        try:
            response = requests.delete(f"{API_BASE}/items?id={fake_id}", timeout=10)
            
            if response.status_code == 404:
                data = response.json()
                if 'not found' in data.get('error', '').lower():
                    self.log_result("Item Deletion (Non-existent)", True, "Correctly returned 404 for non-existent item")
                    return True
                else:
                    self.log_result("Item Deletion (Non-existent)", False, "Wrong error message", data)
            else:
                self.log_result("Item Deletion (Non-existent)", False, f"Expected 404, got {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Item Deletion (Non-existent)", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_expired_share_handling(self):
        """Test expired share handling"""
        test_data = self.generate_test_data()
        
        # Create share that expires in 1 second
        payload = {
            'linkId': test_data['linkId'],
            'salt': test_data['salt'],
            'hasPassword': False,
            'expiresAt': (datetime.now() + timedelta(seconds=1)).isoformat(),
            'customSlug': None
        }
        
        try:
            # Create the share
            response = requests.post(f"{API_BASE}/shares", json=payload, timeout=10)
            if response.status_code != 200:
                self.log_result("Expired Share Handling", False, "Failed to create test share")
                return False
            
            # Wait for expiration
            import time
            time.sleep(2)
            
            # Try to access expired share
            response = requests.get(f"{API_BASE}/shares?id={test_data['linkId']}", timeout=10)
            
            if response.status_code == 410:
                data = response.json()
                if 'expired' in data.get('error', '').lower():
                    self.log_result("Expired Share Handling", True, "Correctly returned 410 for expired share")
                    return True
                else:
                    self.log_result("Expired Share Handling", False, "Wrong error message", data)
            else:
                self.log_result("Expired Share Handling", False, f"Expected 410, got {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Expired Share Handling", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_database_integration(self):
        """Test database integration and data storage"""
        if not self.created_shares:
            self.log_result("Database Integration", False, "No shares available for testing")
            return False
        
        link_id = self.created_shares[0]
        
        try:
            # Get share data
            response = requests.get(f"{API_BASE}/shares?id={link_id}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                
                # Verify salt is properly stored and retrieved as array
                if 'salt' in data and isinstance(data['salt'], dict):
                    # Check if salt can be converted to Uint8Array format
                    salt_values = list(data['salt'].values()) if isinstance(data['salt'], dict) else data['salt']
                    if all(isinstance(x, int) and 0 <= x <= 255 for x in salt_values):
                        self.log_result("Database Integration (Salt)", True, "Salt properly stored as byte array")
                    else:
                        self.log_result("Database Integration (Salt)", False, "Salt format invalid", data['salt'])
                else:
                    self.log_result("Database Integration (Salt)", False, "Salt missing or wrong format", data.get('salt'))
                
                # Verify other required fields
                required_fields = ['linkId', 'hasPassword', 'expiresAt', 'itemCount']
                missing_fields = [field for field in required_fields if field not in data]
                if missing_fields:
                    self.log_result("Database Integration (Fields)", False, f"Missing fields: {missing_fields}")
                else:
                    self.log_result("Database Integration (Fields)", True, "All required fields present")
                
                return True
            else:
                self.log_result("Database Integration", False, f"HTTP {response.status_code}", response.text)
                
        except Exception as e:
            self.log_result("Database Integration", False, f"Request failed: {str(e)}")
        
        return False
    
    def test_cors_headers(self):
        """Test CORS headers are properly set"""
        try:
            response = requests.options(f"{API_BASE}/shares", timeout=10)
            
            if response.status_code == 200:
                headers = response.headers
                cors_headers = [
                    'Access-Control-Allow-Origin',
                    'Access-Control-Allow-Methods',
                    'Access-Control-Allow-Headers'
                ]
                
                missing_headers = [h for h in cors_headers if h not in headers]
                if missing_headers:
                    self.log_result("CORS Headers", False, f"Missing headers: {missing_headers}")
                else:
                    self.log_result("CORS Headers", True, "All CORS headers present")
                    return True
            else:
                self.log_result("CORS Headers", False, f"OPTIONS request failed: {response.status_code}")
                
        except Exception as e:
            self.log_result("CORS Headers", False, f"Request failed: {str(e)}")
        
        return False
    
    def run_all_tests(self):
        """Run all backend tests"""
        print(f"🚀 Starting CryptLink Backend API Tests")
        print(f"📍 Testing against: {API_BASE}")
        print("=" * 60)
        
        # Test sequence - order matters for dependencies
        test_methods = [
            self.test_cors_headers,
            self.test_share_creation_basic,
            self.test_share_creation_with_password,
            self.test_share_creation_custom_slug,
            self.test_duplicate_custom_slug,
            self.test_share_access_by_linkid,
            self.test_share_access_nonexistent,
            self.test_database_integration,
            self.test_item_creation,
            self.test_item_creation_file,
            self.test_item_retrieval,
            self.test_item_update,
            self.test_item_deletion,
            self.test_item_deletion_nonexistent,
            self.test_expired_share_handling,
        ]
        
        for test_method in test_methods:
            try:
                test_method()
            except Exception as e:
                self.log_result(test_method.__name__, False, f"Test execution failed: {str(e)}")
            print()  # Add spacing between tests
        
        # Summary
        print("=" * 60)
        print("📊 TEST SUMMARY")
        print("=" * 60)
        
        passed = sum(1 for r in self.test_results if r['success'])
        total = len(self.test_results)
        
        print(f"✅ Passed: {passed}")
        print(f"❌ Failed: {total - passed}")
        print(f"📈 Success Rate: {(passed/total)*100:.1f}%")
        
        if total - passed > 0:
            print("\n🔍 FAILED TESTS:")
            for result in self.test_results:
                if not result['success']:
                    print(f"   • {result['test']}: {result['message']}")
        
        return passed, total

def main():
    """Main test execution"""
    tester = CryptLinkTester()
    passed, total = tester.run_all_tests()
    
    # Exit with appropriate code
    sys.exit(0 if passed == total else 1)

if __name__ == "__main__":
    main()