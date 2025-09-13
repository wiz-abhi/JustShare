#!/usr/bin/env python3
"""
Comprehensive CryptLink Backend Test Suite
Additional tests to verify all backend functionality
"""

import requests
import json
import time
import uuid
from datetime import datetime, timedelta

BASE_URL = "http://localhost:3000"
API_BASE = f"{BASE_URL}/api"

class ComprehensiveTester:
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
    
    def test_password_protected_shares(self):
        """Test password-protected share creation and access"""
        print("\n=== Testing Password-Protected Shares ===")
        
        link_id = str(uuid.uuid4())
        share_data = {
            "linkId": link_id,
            "salt": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            "hasPassword": True,
            "expiresAt": (datetime.now() + timedelta(hours=1)).isoformat()
        }
        
        try:
            # Create password-protected share
            response = self.session.post(f"{API_BASE}/shares", json=share_data)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('success') and data.get('linkId') == link_id:
                    # Access the share
                    get_response = self.session.get(f"{API_BASE}/shares?id={link_id}")
                    
                    if get_response.status_code == 200:
                        retrieved_data = get_response.json()
                        if retrieved_data.get('hasPassword') == True:
                            self.log_test("Password-Protected Share", True, 
                                        "Successfully created and accessed password-protected share")
                        else:
                            self.log_test("Password-Protected Share", False, 
                                        "hasPassword flag not set correctly")
                    else:
                        self.log_test("Password-Protected Share", False, 
                                    f"Failed to access share: HTTP {get_response.status_code}")
                else:
                    self.log_test("Password-Protected Share", False, 
                                f"Invalid response: {data}")
            else:
                self.log_test("Password-Protected Share", False, 
                            f"Failed to create share: HTTP {response.status_code}")
                
        except Exception as e:
            self.log_test("Password-Protected Share", False, f"Exception: {str(e)}")
    
    def test_item_crud_operations(self):
        """Test complete CRUD operations for items"""
        print("\n=== Testing Item CRUD Operations ===")
        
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
                # Create item
                item_id = str(uuid.uuid4())
                item_data = {
                    "linkId": link_id,
                    "itemId": item_id,
                    "encryptedData": "dGVzdCBkYXRh",  # base64 encoded "test data"
                    "iv": [11, 22, 33, 44, 55, 66, 77, 88, 99, 110, 121, 132],
                    "type": "text",
                    "filename": "test-file.txt",
                    "size": 1024
                }
                
                # CREATE
                create_response = self.session.post(f"{API_BASE}/items", json=item_data)
                if create_response.status_code == 200:
                    self.log_test("Item CREATE", True, "Successfully created item")
                    
                    # READ
                    read_response = self.session.get(f"{API_BASE}/items?linkId={link_id}")
                    if read_response.status_code == 200:
                        items_data = read_response.json()
                        items = items_data.get('items', [])
                        if items and len(items) > 0:
                            item = items[0]
                            if item.get('itemId') == item_id:
                                self.log_test("Item READ", True, "Successfully retrieved item")
                                
                                # UPDATE
                                update_data = {
                                    "itemId": item_id,
                                    "encryptedData": "dXBkYXRlZCBkYXRh",  # base64 encoded "updated data"
                                    "iv": [21, 32, 43, 54, 65, 76, 87, 98, 109, 120, 131, 142]
                                }
                                
                                update_response = self.session.put(f"{API_BASE}/items", json=update_data)
                                if update_response.status_code == 200:
                                    self.log_test("Item UPDATE", True, "Successfully updated item")
                                    
                                    # DELETE
                                    delete_response = self.session.delete(f"{API_BASE}/items?id={item_id}")
                                    if delete_response.status_code == 200:
                                        self.log_test("Item DELETE", True, "Successfully deleted item")
                                    else:
                                        self.log_test("Item DELETE", False, 
                                                    f"Failed to delete: HTTP {delete_response.status_code}")
                                else:
                                    self.log_test("Item UPDATE", False, 
                                                f"Failed to update: HTTP {update_response.status_code}")
                            else:
                                self.log_test("Item READ", False, "Retrieved wrong item")
                        else:
                            self.log_test("Item READ", False, "No items retrieved")
                    else:
                        self.log_test("Item READ", False, 
                                    f"Failed to read: HTTP {read_response.status_code}")
                else:
                    self.log_test("Item CREATE", False, 
                                f"Failed to create: HTTP {create_response.status_code}")
            else:
                self.log_test("Item CRUD Operations", False, 
                            f"Failed to create share: HTTP {share_response.status_code}")
                
        except Exception as e:
            self.log_test("Item CRUD Operations", False, f"Exception: {str(e)}")
    
    def test_error_handling(self):
        """Test error handling scenarios"""
        print("\n=== Testing Error Handling ===")
        
        try:
            # Test non-existent share access
            fake_id = str(uuid.uuid4())
            response = self.session.get(f"{API_BASE}/shares?id={fake_id}")
            
            if response.status_code == 404:
                error_data = response.json()
                if 'not found' in error_data.get('error', '').lower():
                    self.log_test("404 Error Handling", True, "Correctly returned 404 for non-existent share")
                else:
                    self.log_test("404 Error Handling", False, f"Wrong error message: {error_data}")
            else:
                self.log_test("404 Error Handling", False, f"Expected 404, got {response.status_code}")
            
            # Test non-existent item deletion
            fake_item_id = str(uuid.uuid4())
            delete_response = self.session.delete(f"{API_BASE}/items?id={fake_item_id}")
            
            if delete_response.status_code == 404:
                error_data = delete_response.json()
                if 'not found' in error_data.get('error', '').lower():
                    self.log_test("Item 404 Error Handling", True, "Correctly returned 404 for non-existent item")
                else:
                    self.log_test("Item 404 Error Handling", False, f"Wrong error message: {error_data}")
            else:
                self.log_test("Item 404 Error Handling", False, f"Expected 404, got {delete_response.status_code}")
                
        except Exception as e:
            self.log_test("Error Handling", False, f"Exception: {str(e)}")
    
    def test_cors_headers(self):
        """Test CORS headers"""
        print("\n=== Testing CORS Headers ===")
        
        try:
            response = self.session.options(f"{API_BASE}/shares")
            
            if response.status_code == 200:
                headers = response.headers
                required_cors_headers = [
                    'Access-Control-Allow-Origin',
                    'Access-Control-Allow-Methods',
                    'Access-Control-Allow-Headers'
                ]
                
                missing_headers = [h for h in required_cors_headers if h not in headers]
                if not missing_headers:
                    self.log_test("CORS Headers", True, "All required CORS headers present")
                else:
                    self.log_test("CORS Headers", False, f"Missing headers: {missing_headers}")
            else:
                self.log_test("CORS Headers", False, f"OPTIONS request failed: HTTP {response.status_code}")
                
        except Exception as e:
            self.log_test("CORS Headers", False, f"Exception: {str(e)}")
    
    def run_comprehensive_tests(self):
        """Run all comprehensive tests"""
        print(f"🚀 Starting Comprehensive CryptLink Backend Tests")
        print(f"📍 Testing against: {API_BASE}")
        print("=" * 60)
        
        self.test_password_protected_shares()
        self.test_item_crud_operations()
        self.test_error_handling()
        self.test_cors_headers()
        
        # Summary
        self.print_summary()
    
    def print_summary(self):
        """Print test summary"""
        print("\n" + "=" * 60)
        print("🏁 COMPREHENSIVE TEST SUMMARY")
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

if __name__ == "__main__":
    tester = ComprehensiveTester()
    tester.run_comprehensive_tests()