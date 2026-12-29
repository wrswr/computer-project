"""Record small bright isolated components of the official front view as bounding boxes."""
from PIL import Image
from pathlib import Path
import json,sys
im=Image.open(sys.argv[1]).convert('L')
assert im.size==(1000,800)
windows=[(174,60,278,92),(378,130,504,173),(400,173,429,414),(424,248,445,412),(620,135,672,520),(650,60,849,110),(780,106,849,229),(782,232,817,453),(786,461,846,565),(339,421,428,482),(498,463,646,484),(253,439,332,514),(174,486,249,681),(206,608,289,746),(319,550,521,564),(586,486,628,622),(403,604,541,675),(253,706,614,747),(612,711,726,745),(712,710,846,731),(334,593,376,620),(588,608,628,680),(306,649,370,678),(784,392,850,410)]
pts={(x,y) for a,b,c,d in windows for x in range(a,c) for y in range(b,d) if im.getpixel((x,y))>119}
pads=[]
while pts:
 q=[pts.pop()]
 for x,y in q:
  for a in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
   if a in pts:q.append(a);pts.remove(a)
 xx,yy=zip(*q);w=max(xx)-min(xx)+1;h=max(yy)-min(yy)+1
 if 2<=len(q)<=17 and max(w,h)<=6 and len(q)>=w*h*.6:
  pads.append([(max(xx)+min(xx))/2,(max(yy)+min(yy))/2,w*.84,h*.84])
Path(__file__).with_name('surface-points.json').write_text(json.dumps(sorted(pads),separators=(',',':')))
print(len(pads))
