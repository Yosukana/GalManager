import requests

TOKEN_VNDB = "4u5o-yo4eo-68ygd-zbz6-jsuoc-dt7tz-eo6t"

url = "https://api.vndb.org/kana/vn"
headers = {"Content-Type": "application/json"}
data = {
    "filters": ["search", "=", "千恋万花"],
    "fields": "titles{lang, main, title}, image.url, rating, va{character{name}}"
}

response = requests.post(url=url, headers=headers, json=data)

print(response.content.decode('utf-8'))