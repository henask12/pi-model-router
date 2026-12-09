# Start / attach the throwaway Pi container (Windows).
# Does NOT mount host ~/.pi — credentials stay in Docker volume pi-agent-home.

$ErrorActionPreference = "Stop"
$env:Path = "$env:ProgramFiles\Docker\Docker\resources\bin;" + $env:Path

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Name = "routingai-pi"
$Image = "routingai-pi-sandbox"

Set-Location $Root

docker build -t $Image -f Dockerfile.pi .

$existing = docker ps -a --filter "name=^/${Name}$" --format "{{.ID}}"
if ($existing) {
  docker rm -f $Name | Out-Null
}

docker run -d --name $Name `
  -v "${Root}:/workspace" `
  -v "pi-agent-home:/root/.pi/agent" `
  $Image

docker exec $Name pi --version
Write-Host ""
Write-Host "Container '$Name' is running."
Write-Host "Enter it with:  docker exec -it $Name bash"
Write-Host "Start Pi with:  docker exec -it $Name pi"
