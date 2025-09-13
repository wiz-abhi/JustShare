#!/usr/bin/env python3
"""
CryptLink Backend API Test Suite
Focus: Testing fixed backend issues including custom slug functionality, 
array handling for salt/IV data, and URL format verification.
"""

import requests
import json
import time
import uuid
from datetime import datetime, timedelta
import os

# Get base URL from environment
BASE_URL = "https://cryptlink.preview.emergentagent.com"
API_BASE = f"{BASE_URL}/api"

class CryptLinkTester:
    def __init__(self):
        self.test_results = []
        self.session = requests.Session()
        
    def log_test(self, test_name, success, details=""):
        """Log test results"""
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status}: {test_name}")
        if details:
            print(f"   Details: {details}")
        
        self.test_results.append({
            'test': test_name,
            'success': success,
            'details': details
        })
    
    def test_share_creation_with_custom_slug(self):
        """Test 1: Share Creation with Custom Slug - Priority Focus"""
        print("\n=== Testing Share Creation with Custom Slug ===")
        
        # Test data with custom slug
        custom_slug = f"my-secure-link-{int(time.time())}"
        link_id = str(uuid.uuid4())
        salt_data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]  # Array format
        
        share_data = {
            "linkId": link_id,
            "salt": salt_data,
            "hasPassword": True,
            "expiresAt": (datetime.now() + timedelta(hours=24)).isoformat(),
            "customSlug": custom_slug
        }
        
        try:
            response = self.session.post(f"{API_BASE}/shares", json=share_data)
            
            if response.status_code == 200:
                data = response.json()
                expected_url = f"/s/{custom_slug}"
                
                if data.get('shareUrl') == expected_url:
                    self.log_test("Custom Slug Share Creation", True, 
                                f"Created share with custom slug '{custom_slug}', URL: {data.get('shareUrl')}")
                    return link_id, custom_slug
                else:
                    self.log_test("Custom Slug Share Creation", False, 
                                f"Wrong URL format. Expected: {expected_url}, Got: {data.get('shareUrl')}")
            else:
                self.log_test("Custom Slug Share Creation", False, 
                            f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Custom Slug Share Creation", False, f"Exception: {str(e)}")
            
        return None, None
    
    def test_array_handling_for_salt_data(self):
        """Test 2: Array Handling Fix for Salt Data - Priority Focus"""
        print("\n=== Testing Array Handling for Salt/IV Data ===")
        
        link_id = str(uuid.uuid4())
        
        # Test with array format salt (the fix)
        salt_array = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160]
        
        share_data = {
            "linkId": link_id,
            "salt": salt_array,  # Array format
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat()
        }
        
        try:
            # Create share
            response = self.session.post(f"{API_BASE}/shares", json=share_data)
            
            if response.status_code == 200:
                # Retrieve share to verify salt is stored as array
                get_response = self.session.get(f"{API_BASE}/shares?id={link_id}")
                
                if get_response.status_code == 200:
                    retrieved_data = get_response.json()
                    retrieved_salt = retrieved_data.get('salt')
                    
                    if isinstance(retrieved_salt, list) and retrieved_salt == salt_array:
                        self.log_test("Salt Array Storage/Retrieval", True, 
                                    f"Salt properly stored and retrieved as array: {len(retrieved_salt)} elements")
                        return link_id
                    else:
                        self.log_test("Salt Array Storage/Retrieval", False, 
                                    f"Salt not properly handled. Expected array, got: {type(retrieved_salt)}")
                else:
                    self.log_test("Salt Array Storage/Retrieval", False, 
                                f"Failed to retrieve share: HTTP {get_response.status_code}")
            else:
                self.log_test("Salt Array Storage/Retrieval", False, 
                            f"Failed to create share: HTTP {response.status_code}")
                
        except Exception as e:
            self.log_test("Salt Array Storage/Retrieval", False, f"Exception: {str(e)}")
            
        return None
    
    def test_iv_array_handling_in_items(self):
        """Test 3: IV Array Handling in Items - Priority Focus"""
        print("\n=== Testing IV Array Handling in Items ===")
        
        # First create a share
        link_id = str(uuid.uuid4())
        share_data = {
            "linkId": link_id,
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat()
        }
        
        try:
            share_response = self.session.post(f"{API_BASE}/shares", json=share_data)
            
            if share_response.status_code == 200:
                # Create item with IV array
                item_id = str(uuid.uuid4())
                iv_array = [11, 22, 33, 44, 55, 66, 77, 88, 99, 110, 121, 132]
                
                item_data = {
                    "linkId": link_id,
                    "itemId": item_id,
                    "encryptedData": "base64encodeddata==",
                    "iv": iv_array,  # Array format
                    "type": "text",
                    "filename": "test.txt",
                    "size": 100
                }
                
                item_response = self.session.post(f"{API_BASE}/items", json=item_data)
                
                if item_response.status_code == 200:
                    # Retrieve items to verify IV is stored as array
                    get_items_response = self.session.get(f"{API_BASE}/items?linkId={link_id}")
                    
                    if get_items_response.status_code == 200:
                        items_data = get_items_response.json()
                        items = items_data.get('items', [])
                        
                        if items and len(items) > 0:
                            retrieved_iv = items[0].get('iv')
                            
                            if isinstance(retrieved_iv, list) and retrieved_iv == iv_array:
                                self.log_test("IV Array Storage/Retrieval", True, 
                                            f"IV properly stored and retrieved as array: {len(retrieved_iv)} elements")
                            else:
                                self.log_test("IV Array Storage/Retrieval", False, 
                                            f"IV not properly handled. Expected array, got: {type(retrieved_iv)}")
                        else:
                            self.log_test("IV Array Storage/Retrieval", False, "No items retrieved")
                    else:
                        self.log_test("IV Array Storage/Retrieval", False, 
                                    f"Failed to retrieve items: HTTP {get_items_response.status_code}")
                else:
                    self.log_test("IV Array Storage/Retrieval", False, 
                                f"Failed to create item: HTTP {item_response.status_code}")
            else:
                self.log_test("IV Array Storage/Retrieval", False, 
                            f"Failed to create share: HTTP {share_response.status_code}")
                
        except Exception as e:
            self.log_test("IV Array Storage/Retrieval", False, f"Exception: {str(e)}")
    
    def test_url_format_verification(self):
        """Test 4: URL Format Verification - Priority Focus"""
        print("\n=== Testing URL Format Verification ===")
        
        # Test 1: Custom slug URL format
        custom_slug = f"test-url-format-{int(time.time())}"
        link_id_1 = str(uuid.uuid4())
        
        share_data_1 = {
            "linkId": link_id_1,
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat(),
            "customSlug": custom_slug
        }
        
        # Test 2: Regular linkId URL format
        link_id_2 = str(uuid.uuid4())
        share_data_2 = {
            "linkId": link_id_2,
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat()
        }
        
        try:
            # Test custom slug URL format
            response_1 = self.session.post(f"{API_BASE}/shares", json=share_data_1)
            if response_1.status_code == 200:
                data_1 = response_1.json()
                expected_custom_url = f"/s/{custom_slug}"
                
                if data_1.get('shareUrl') == expected_custom_url:
                    self.log_test("Custom Slug URL Format", True, 
                                f"Correct format: {data_1.get('shareUrl')}")
                else:
                    self.log_test("Custom Slug URL Format", False, 
                                f"Wrong format. Expected: {expected_custom_url}, Got: {data_1.get('shareUrl')}")
            
            # Test regular linkId URL format
            response_2 = self.session.post(f"{API_BASE}/shares", json=share_data_2)
            if response_2.status_code == 200:
                data_2 = response_2.json()
                expected_linkid_url = f"/s/{link_id_2}"
                
                if data_2.get('shareUrl') == expected_linkid_url:
                    self.log_test("LinkId URL Format", True, 
                                f"Correct format: {data_2.get('shareUrl')}")
                else:
                    self.log_test("LinkId URL Format", False, 
                                f"Wrong format. Expected: {expected_linkid_url}, Got: {data_2.get('shareUrl')}")
                                
        except Exception as e:
            self.log_test("URL Format Verification", False, f"Exception: {str(e)}")
    
    def test_custom_slug_access(self, custom_slug):
        """Test 5: Custom Slug Access - Priority Focus"""
        print("\n=== Testing Custom Slug Access ===")
        
        if not custom_slug:
            self.log_test("Custom Slug Access", False, "No custom slug available from previous test")
            return
            
        try:
            # Access share via custom slug
            response = self.session.get(f"{API_BASE}/shares?id={custom_slug}")
            
            if response.status_code == 200:
                data = response.json()
                if 'linkId' in data and 'salt' in data:
                    self.log_test("Custom Slug Access", True, 
                                f"Successfully accessed share via custom slug '{custom_slug}'")
                else:
                    self.log_test("Custom Slug Access", False, 
                                "Response missing required fields")
            else:
                self.log_test("Custom Slug Access", False, 
                            f"Failed to access via custom slug: HTTP {response.status_code}")
                
        except Exception as e:
            self.log_test("Custom Slug Access", False, f"Exception: {str(e)}")
    
    def test_ttl_and_expiration(self):
        """Test 6: TTL and Expiration - Priority Focus"""
        print("\n=== Testing TTL and Expiration ===")
        
        # Create share that expires in 2 seconds
        link_id = str(uuid.uuid4())
        expiry_time = datetime.now() + timedelta(seconds=2)
        
        share_data = {
            "linkId": link_id,
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": expiry_time.isoformat()
        }
        
        try:
            # Create share
            response = self.session.post(f"{API_BASE}/shares", json=share_data)
            
            if response.status_code == 200:
                # Access immediately (should work)
                immediate_response = self.session.get(f"{API_BASE}/shares?id={link_id}")
                
                if immediate_response.status_code == 200:
                    self.log_test("TTL - Immediate Access", True, "Share accessible before expiration")
                    
                    # Wait for expiration
                    print("   Waiting for share to expire...")
                    time.sleep(3)
                    
                    # Access after expiration (should fail with 410)
                    expired_response = self.session.get(f"{API_BASE}/shares?id={link_id}")
                    
                    if expired_response.status_code == 410:
                        self.log_test("TTL - Expired Access", True, "Share properly expired with 410 status")
                    else:
                        self.log_test("TTL - Expired Access", False, 
                                    f"Expected 410, got {expired_response.status_code}")
                else:
                    self.log_test("TTL - Immediate Access", False, 
                                f"Failed immediate access: HTTP {immediate_response.status_code}")
            else:
                self.log_test("TTL - Share Creation", False, 
                            f"Failed to create expiring share: HTTP {response.status_code}")
                
        except Exception as e:
            self.log_test("TTL and Expiration", False, f"Exception: {str(e)}")
    
    def test_duplicate_custom_slug_handling(self):
        """Test 7: Duplicate Custom Slug Handling"""
        print("\n=== Testing Duplicate Custom Slug Handling ===")
        
        custom_slug = f"duplicate-test-{int(time.time())}"
        
        # Create first share with custom slug
        share_data_1 = {
            "linkId": str(uuid.uuid4()),
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat(),
            "customSlug": custom_slug
        }
        
        # Create second share with same custom slug
        share_data_2 = {
            "linkId": str(uuid.uuid4()),
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": False,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat(),
            "customSlug": custom_slug
        }
        
        try:
            # Create first share
            response_1 = self.session.post(f"{API_BASE}/shares", json=share_data_1)
            
            if response_1.status_code == 200:
                # Try to create second share with same slug
                response_2 = self.session.post(f"{API_BASE}/shares", json=share_data_2)
                
                if response_2.status_code == 400:
                    error_data = response_2.json()
                    if 'Custom link already exists' in error_data.get('error', ''):
                        self.log_test("Duplicate Custom Slug Handling", True, 
                                    "Properly rejected duplicate custom slug with 400 error")
                    else:
                        self.log_test("Duplicate Custom Slug Handling", False, 
                                    f"Wrong error message: {error_data.get('error')}")
                else:
                    self.log_test("Duplicate Custom Slug Handling", False, 
                                f"Expected 400, got {response_2.status_code}")
            else:
                self.log_test("Duplicate Custom Slug Handling", False, 
                            f"Failed to create first share: HTTP {response_1.status_code}")
                
        except Exception as e:
            self.log_test("Duplicate Custom Slug Handling", False, f"Exception: {str(e)}")
    
    def run_priority_tests(self):
        """Run all priority tests focusing on the fixed issues"""
        print(f"🚀 Starting CryptLink Backend Priority Tests")
        print(f"📍 Testing against: {API_BASE}")
        print("=" * 60)
        
        # Priority Test 1: Share Creation with Custom Slug
        link_id, custom_slug = self.test_share_creation_with_custom_slug()
        
        # Priority Test 2: Array Handling for Salt Data
        self.test_array_handling_for_salt_data()
        
        # Priority Test 3: IV Array Handling in Items
        self.test_iv_array_handling_in_items()
        
        # Priority Test 4: URL Format Verification
        self.test_url_format_verification()
        
        # Priority Test 5: Custom Slug Access
        self.test_custom_slug_access(custom_slug)
        
        # Priority Test 6: TTL and Expiration
        self.test_ttl_and_expiration()
        
        # Additional Test: Duplicate Custom Slug Handling
        self.test_duplicate_custom_slug_handling()
        
        # Summary
        self.print_summary()
    
    def print_summary(self):
        """Print test summary"""
        print("\n" + "=" * 60)
        print("🏁 TEST SUMMARY")
        print("=" * 60)
        
        passed = sum(1 for result in self.test_results if result['success'])
        total = len(self.test_results)
        
        print(f"✅ Passed: {passed}/{total} ({(passed/total)*100:.1f}%)")
        
        if passed < total:
            print(f"❌ Failed: {total - passed}")
            print("\nFailed Tests:")
            for result in self.test_results:
                if not result['success']:
                    print(f"  - {result['test']}: {result['details']}")
        
        print("\nPriority Focus Areas Status:")
        priority_tests = [
            "Custom Slug Share Creation",
            "Salt Array Storage/Retrieval", 
            "IV Array Storage/Retrieval",
            "Custom Slug URL Format",
            "LinkId URL Format",
            "Custom Slug Access",
            "TTL - Expired Access"
        ]
        
        for test_name in priority_tests:
            result = next((r for r in self.test_results if test_name in r['test']), None)
            if result:
                status = "✅" if result['success'] else "❌"
                print(f"  {status} {test_name}")

if __name__ == "__main__":
    tester = CryptLinkTester()
    tester.run_priority_tests()