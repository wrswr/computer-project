"""Editable single-slot cutaway and removable DIMM, sized to the training board."""
from pathlib import Path
import math
import sys

import bpy

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, legend, material, mesh, nickel, polymer, shot, tubes


resin = material("Slot molded graphite resin",(.041,.052,.061),.08,.46,.15)
latch_mat = material("Latch reinforced nylon",(.105,.128,.143),.05,.47,.11)
gold = material("Gold-plated connector contacts",(.79,.47,.13),.83,.25)
pcb = material("DIMM dark green solder mask",(.017,.108,.076),.19,.40,.13)
laminate = material("Exposed fiberglass edge",(.28,.19,.091),.02,.53)
chip = material("Memory package epoxy",(.027,.031,.042),.09,.57,.16)
KEY_X = .60
HALF_KEY = .105


def panel(name, outline, thickness, mat, group, parent):
    n = len(outline)
    vertices = [(x,y,z) for y in (-thickness/2,thickness/2) for x,z in outline]
    faces = [tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces.extend((i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n))
    result = mesh(name,vertices,faces,mat,group,parent)
    result.data.materials.append(laminate)
    for face in list(result.data.polygons)[2:]:
        face.material_index = 1
    return result


def make_latch(group,root,sign,lod):
    pivot_x = sign*6.76
    side = "left" if sign < 0 else "right"
    hinge = empty("dimm_latch_"+side,group,(pivot_x,0,.375),root)
    if not lod:
        hinge.rotation_euler.y = sign*math.radians(33)
    box("Ejector foot",(-sign*.22,0,-.10),(.49,.173,.125),latch_mat,group,hinge,.035)
    for y in (-.205,.205):
        jaw = box("Latch fork cheek",(sign*.035,y,.292),(.28,.15,.69),latch_mat,group,hinge,.049)
        jaw.rotation_euler.y = sign*math.radians(8)
    box("Thumb lever",(sign*.184,0,.60),(.53,.51,.14),latch_mat,group,hinge,.054)
    box("Lock tooth",(-sign*.189,0,.357),(.23,.166,.095),latch_mat,group,hinge,.032)
    for side_y in (-.284,.284):
        pin = cap("Latch pivot pin",.104,.052,(0,side_y,0),nickel,group,hinge,12 if lod else 24)
        pin.rotation_euler.x = math.pi/2
    if not lod:
        for i in range(4):
            box("Thumb lever grip",(sign*(.02+i*.09),0,.682),(.034,.38,.028),polymer,group,hinge,.007)


def make_dimm(group,root,lod):
    module = empty("dimm_module",group,(0,0,.42) if lod else (.05,1.67,1.16),root)
    if not lod:
        module.rotation_euler.x = -math.radians(30)
    outline = [(-6.67,.05),(-6.60,0),(KEY_X-HALF_KEY,0),(KEY_X-HALF_KEY,.20),
               (KEY_X-.062,.23),(KEY_X+.062,.23),(KEY_X+HALF_KEY,.20),
               (KEY_X+HALF_KEY,0),(6.60,0),(6.67,.05),(6.67,.34),(6.51,.34),
               (6.51,.56),(6.67,.56),(6.67,3.09),(-6.67,3.09),(-6.67,.56),
               (-6.51,.56),(-6.51,.34),(-6.67,.34)]
    panel("Removable DIMM PCB with keyed notch",outline,.137,pcb,group,module)
    if not lod:
        for i in range(8):
            x = -5.38+i*1.54
            box("DIMM DRAM package",(x,-.132,1.71),(1.12,.13,.81),chip,group,module,.038)
        box("Memory power management package",(.57,-.141,2.51),(.84,.15,.38),chip,group,module,.03)
        legend("DDR5  /  TRAINING DIMM",(-6.3,-.079,2.72),.19,group,module).rotation_euler.x = math.pi/2
    else:
        for i in range(8):
            box("DIMM DRAM package",(-5.38+i*1.54,-.132,1.71),(1.12,.13,.81),chip,group,module)
    return module


def make_slot(group,lod):
    root = empty("DIMM slot assembly",group)
    box("Slot molded base",(0,0,.143),(13.87,.76,.286),resin,group,root,.037)
    for side in (-1,1):
        box("Slot guide rail",(0,side*.264,.485),(13.59,.194,.62),resin,group,root,.031)
        box("Entry lip chamfer strip",(0,side*.223,.783),(13.46,.098,.073),latch_mat,group,root,.025)
    box("Asymmetric DDR5 key bridge",(KEY_X,0,.458),(.166,.364,.324),resin,group,root,.018)
    dimm = make_dimm(group,root,lod)
    for i in range(144):
        x = -6.42+i*.0898
        if abs(x-KEY_X)<.157:
            continue
        for side in (-1,1):
            if lod:
                contact = [(x+dx,side*y,z) for dx,y,z in
                           ((-.017,.22,.405),(.017,.22,.405),(.017,.105,.545),(-.017,.105,.545))]
                mesh("Slot spring contact",contact,[(0,1,2,3) if side>0 else (3,2,1,0)],gold,group,root)
            else:
                path = [(x,side*.258,.335),(x,side*.218,.401),(x,side*.155,.469),
                        (x,side*.116,.527),(x,side*.137,.568),(x,side*.171,.586)]
                tubes("Slot spring contact",[path],.019,gold,group,root)
            if lod:
                pad = [(x+dx,side*.071,z) for dx,z in
                       ((-.024,.025),(.024,.025),(.024,.257),(-.024,.257))]
                mesh("DIMM gold finger",pad,[(3,2,1,0) if side>0 else (0,1,2,3)],gold,group,dimm)
            else:
                box("DIMM gold finger",(x,side*.072,.141),(.048,.014,.232),gold,group,dimm)
    for sign in (-1,1):
        for y in (-.254,.254):
            box("Fixed pivot support",(sign*6.75,y,.36),(.54,.201,.55),resin,group,root,.05)
        make_latch(group,root,sign,lod)


default = bpy.context.scene
scene = shot("dimm-slot",make_slot,(5.1,-12.6,13.3),(0,.76,1.28),16.7,-.09)
bpy.data.scenes.remove(default)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"dimm-slot.blend"))
if "--source-only" not in sys.argv:
    bpy.ops.render.render(write_still=True)
