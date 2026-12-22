"""Render full-scene material and wire review sheets via the shared QA skill."""
import sys
from pathlib import Path
import bpy
sys.path.insert(0, r'C:/Users/Admin123/Documents/ChatGPT/电脑挑战/.agents/skills/blender-asset-qa/scripts')
import review_shots
objects=[o.name for o in bpy.context.scene.objects if o.type=='MESH']
root=Path(r'E:/computerstudy/docs/art/asus-rog-z390f-photo-study')
review_shots.run(objects=objects,out=str(root/'qa-final-material.png'),views=['top','three_quarter','bottom'],mode='material',res=512)
review_shots.run(objects=objects,out=str(root/'qa-final-wire.png'),views=['top','three_quarter'],mode='wire',res=512)
