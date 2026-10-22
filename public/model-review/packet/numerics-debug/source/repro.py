"""Actual deterministic CPU miniature; not a reported GPU/model runtime defect.
Run with Python standard library: python repro.py. Diagnostic snapshots may
round a value without changing the operand consumed by the next operator.
"""
import json, math, struct

def f32(value):
    return struct.unpack('>f',struct.pack('>f',value))[0]

def bf16(value):
    bits=struct.unpack('>I',struct.pack('>f',value))[0]
    bits=(bits+0x7fff+((bits>>16)&1))&0xffff0000
    return struct.unpack('>f',struct.pack('>I',bits))[0]

def project(x,w):
    total=0.0
    for a,b in zip(x,w):
        total=f32(total+f32(a*b))
    return total

def silu(value):
    return f32(value/(1.0+math.exp(-value)))

def run(reference):
    x=[0.5,0.50390625];w=[1.0,1.0];up=bf16(3.0)
    raw=project(x,w)
    snapshot=bf16(raw)
    operand=snapshot if reference else raw
    activation=bf16(silu(operand))
    output=bf16(f32(activation*up))
    return dict(input=x,weights=w,projection_raw=raw,
                gate_snapshot=snapshot,activation_bf16=activation,output_bf16=output)

if __name__=='__main__':
    print(json.dumps({'scope':'Fresh CPU reproduction from this file; no GPU, model, service or nondeterministic input.',
                      'reference':run(True),'candidate':run(False)},indent=2))
