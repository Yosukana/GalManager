import os

import requests

class VNDBQueryBase:
    @staticmethod
    def _execute(method, endpoint, payload, token=None):
        url = f"{os.getenv("VNDB_URL")}/{endpoint}"
        headers = {}
        if token:
            headers["Authorization"] = f"token {token}"
        try:
            if method == "POST":
                response = requests.post(url, headers=headers, json=payload)
            elif method == "PATCH":
                response = requests.patch(url, headers=headers, json=payload)
            else:
                print(f"不支持的HTTP方法: {method}")
                return None
            
            if response.status_code in (200, 204):
                try:
                    return response.json()
                except ValueError:
                    return {"status": "success", "message": "No content returned"}

            error_msg = f"VNDB请求失败 ({response.status_code}): "
            try:
                error_data = response.json()
                error_msg += f"{error_data.get('id', '')}: {error_data.get('msg', '')}"
            except ValueError:
                error_msg += response.text
            
            print(error_msg)
            return None
            
        except requests.exceptions.RequestException as e:
            print(f"网络请求失败: {e}")
            return None

    @staticmethod
    def _execute_paginated_query(endpoint, payload, token=None):
        all_results = []
        page = 1

        while True:
            page_payload = payload.copy()
            page_payload["page"] = page

            page_data = VNDBQueryBase._execute("POST", endpoint, page_payload, token)

            if not page_data:
                break
            
            if "results" in page_data:
                all_results.extend(page_data["results"])
            
            if not page_data.get("more", False):
                break

            page += 1

        return all_results

class VNQuery(VNDBQueryBase):
    @staticmethod
    def get_by_id(vn_id):
        payload = {
            "filters": ["id", "=", vn_id],
            "fields": "titles{lang, main, title}, image.url, rating, va{staff{original}, character{id}}"
        }
        result = VNDBQueryBase._execute("POST", "vn", payload).get("results")
        return result[0] if result else None
    
    @staticmethod
    def search(query_term):
        payload = {
            "filters": ["search", "=", query_term],
            "fields": "titles{lang, main, title}, image.url, rating, va{staff{original}, character{id}}"
        }
        return VNDBQueryBase._execute_paginated_query("vn", payload)
    
class CharacterQuery(VNDBQueryBase):
    @staticmethod
    def get_by_vn(vn_id, page=1):
        filters = ["vn", "=", ["id", "=", vn_id]]
        
        payload = {
            "filters": filters,
            "fields": "original, sex, vns{role, spoiler}, image.url",
            "page": page
        }
        return VNDBQueryBase._execute_paginated_query("character", payload)

class UserListQuery(VNDBQueryBase):
    @staticmethod
    def get_entry(user_id, vn_id):
        payload = {
            "user": user_id,
            "filters": ["id", "=", vn_id],
            "fields": "labels{id, label}, vote, started, finished, notes"
        }
        result = VNDBQueryBase._execute("POST", "ulist", payload).get("results")
        return result[0] if result else None
    
class UserListUpdate(VNDBQueryBase):
    @staticmethod
    def update_entry(vn_id, update_data, token):
        return VNDBQueryBase._execute("PATCH", f"ulist/{vn_id}", update_data, token)