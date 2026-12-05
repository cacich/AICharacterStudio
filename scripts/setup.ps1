param([switch]$Trainer)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
Set-Location $root
function Run([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE) { throw "$exe failed ($LASTEXITCODE)" }
}
function Checkout([string]$repo, [string]$commit, [string]$dir) {
    if (!(Test-Path "$dir/.git")) {
        New-Item -ItemType Directory -Force $dir | Out-Null
        Run git @('-C',$dir,'init')
        Run git @('-C',$dir,'remote','add','origin',"https://github.com/$repo.git")
        Run git @('-C',$dir,'fetch','--depth','1','origin',$commit)
        Run git @('-C',$dir,'checkout','--detach',$commit)
    }
    if ((git -C $dir rev-parse HEAD) -ne $commit) { throw "Existing checkout differs from locked version: $dir" }
}
Checkout 'Comfy-Org/ComfyUI' 'b27006af3d753e4a94cd703d9a2432b68a7e6865' 'runtime/comfyui'
Checkout 'ArcAnima/ComfyUI-Anima-Ref-Adapter' 'f02d54dd34593b4d4ce27b38de2a996049aeac58' 'runtime/adapter-source'
$node = 'runtime/comfyui/custom_nodes/AnimaRef'
if (!(Test-Path $node)) { Run git @('clone','--local','runtime/adapter-source',$node) }
if ((git -C $node rev-parse HEAD) -ne 'f02d54dd34593b4d4ce27b38de2a996049aeac58') { throw 'Adapter revision mismatch' }
# Krea 2 negative prompts at CFG 1 go through NAG (pure PyTorch, no extra dependencies)
Checkout 'iljung1106/ComfyUI-Krea2-NAG' '0afb38dfc4ae4040d621ac5a46e1761b83fa2a43' 'runtime/comfyui/custom_nodes/ComfyUI-Krea2-NAG'
$name = 'comfy-env'
$source = 'comfyui'
if ($Trainer) {
    Checkout 'kohya-ss/sd-scripts' '88ff6b5391e89822d0463df8769591273d0d28b1' 'runtime/trainer'
    $name = 'trainer-env'
    $source = 'trainer'
}
$exe = "$root/runtime/$name/Scripts/python.exe"
if (!(Test-Path $exe)) { Run python @('-m','venv',"runtime/$name") }
$env:PIP_DISABLE_PIP_VERSION_CHECK = '1'
Run $exe @('-m','pip','install','torch==2.14.1','torchvision==0.29.1','--index-url','https://download.pytorch.org/whl/cu130')
Push-Location "runtime/$source"
try {
    $argsList = @('-m','pip','install','-r','requirements.txt')
    if (Test-Path "$root/configs/$name.constraints.txt") { $argsList += @('-c',"$root/configs/$name.constraints.txt") }
    Run $exe $argsList
    if ($Trainer) {
        $tagArgs = @('-m','pip','install','onnx','onnxruntime')
        if (Test-Path "$root/configs/$name.constraints.txt") { $tagArgs += @('-c',"$root/configs/$name.constraints.txt") }
        Run $exe $tagArgs
    } else {
        Run $exe @('-m','pip','install','playwright==1.64.0')
    }
    Run $exe @('-m','pip','check')
} finally { Pop-Location }

