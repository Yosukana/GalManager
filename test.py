import os
import json 
path = "./data/galgames.json"
with open(path, "r", encoding="utf-8") as f:
    print(f.read())
    json.load(f)




# 检查文件是否存在
'''
if not os.path.exists(path):
    print("文件不存在")
else:
    with open(path, "rb") as f:
        raw = f.read()
        print(f"文件大小: {len(raw)} 字节")
        print(f"前30字节: {raw[:30]}")
        
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            data = json.load(f)
            print("JSON 成功解析，内容为：", data)
    except json.JSONDecodeError as e:
        print(f"JSON解析失败：{e}")
'''