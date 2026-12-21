"""Model a case-top front I/O daughterboard, viewed from the connector face."""
from pathlib import Path
from math import pi
import sys

import bpy

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, nickel, paint, polymer, ring, shot, tubes


pcb = material("Dark green solder mask",(.023,.111,.075),.14,.39,.10)
gold = material("Contact plating",(.64,.38,.12),.82,.25)
blue = material("USB-A insulating tongue",(.026,.137,.33),.07,.38)


def make_io(group,lod):
    root = empty("Front panel I/O daughterboard",group)
    box("PCB",(0,.40,.29),(9.8,3.05,.16),pcb,group,root,.06)
    for x in (-4.63,4.63):
        ring("Board mounting eyelet",.15,.27,.07,(x,1.56,.40),gold,group,root,16 if lod else 32)
    for x in (-2.94,-.98):
        for edge in (-1,1):
            box("USB-A shield roof and floor",(x,-.68,.91+edge*.33),(1.53,1.84,.10),nickel,group,root,.035)
            box("USB-A shield side",(x+edge*.721,-.68,.91),(.095,1.84,.65),nickel,group,root,.035)
        box("USB-A rear housing",(x,.16,.91),(1.35,.37,.60),polymer,group,root,.04)
        box("Keyed USB-A contact tongue",(x,-.63,.99),(1.17,1.44,.155),blue,group,root,.04)
        if not lod:
            for i in range(4):
                box("USB-A plated contact",(x-.38+i*.249,-1.04,.906),(.078,.48,.021),gold,group,root,.012)
    usb_c = ring("Recessed USB-C shell",.198,.256,1.29,(.91,-1.01,.75),nickel,group,root,
                 16 if lod else 52)
    usb_c.rotation_euler.x = pi/2
    usb_c.scale.x = 2.17
    box("USB-C rear body",(.91,-.28,.75),(1.08,.53,.55),polymer,group,root,.15)
    box("Reversible USB-C tongue",(.91,-1.02,.75),(.67,1.03,.09),polymer,group,root,.038)
    for face in (-1,1):
        for i in range(4 if lod else 10):
            pitch = .15 if lod else .061
            x = .91+(i-(1.5 if lod else 4.5))*pitch
            box("USB-C plated contact",(x,-1.22,.75+face*.054),(.033,.42,.012),gold,group,root,.004)
    box("Audio jack body",(2.51,-.67,.71),(.95,1.62,.74),polymer,group,root,.09)
    jack = ring("3.5 mm headset socket",.188,.32,.20,(2.51,-1.55,.72),nickel,group,root,20 if lod else 44)
    jack.rotation_euler.x = pi/2
    barrel = ring("Recessed stereo jack sleeve",.169,.185,.38,(2.51,-1.31,.72),polymer,group,root,20)
    barrel.rotation_euler.x = pi/2
    switch = cap("Power switch plunger",.43,.44,(4.10,-1.22,.83),paint,group,root,24 if lod else 48)
    switch.rotation_euler.x = pi/2
    bezel = ring("Power switch bezel",.435,.52,.24,(4.10,-1.25,.83),nickel,group,root,20 if lod else 48)
    bezel.rotation_euler.x = pi/2
    box("Momentary switch body",(4.10,-.51,.80),(1.02,1.31,.92),polymer,group,root,.16)
    if not lod:
        tubes("Power icon", [[(4.10,-1.449,1.04),(4.10,-1.449,.85)],
                            [(4.10+x,-1.451,.82+z) for x,z in
                             ((-.107,.11),(-.151,.03),(-.137,-.06),(-.084,-.125),
                              (0,-.148),(.084,-.125),(.137,-.06),(.151,.03),(.107,.11))]],
              .015,nickel,group,root)
    for index,x in enumerate((-2.58,.35,2.4,4.1)):
        box("Wire harness header",(x,1.0,.64),(.96,.69,.53),polymer,group,root,.10)
        for c in range(4):
            xc = x+(c-1.5)*.15
            box("Header pin",(xc,1.04,.94),(.049,.051,.21),gold,group,root)
            if not lod:
                tubes("Insulated internal lead", [[(xc,1.27,.68),(xc,1.77,.59),
                      (xc+.13,2.31,.54),(xc+.29+index*.009,2.70,.46)]],.052,
                      blue if index==0 else polymer,group,root)


default = bpy.context.scene
scene = shot("front-io",make_io,(10,-17,12),(0,.03,.65),12.7,0)
bpy.data.scenes.remove(default)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"front-io.blend"))
bpy.ops.render.render(write_still=True)
