// macOS: swift scripts/sky-home/tour.swift <directory printed by tour.mjs> <new .mp4>
import Foundation
import ImageIO
import AVFoundation

let paths = CommandLine.arguments
let folder = URL(fileURLWithPath:paths[1],isDirectory:true)
let output = URL(fileURLWithPath:paths[2])
let frames = try FileManager.default.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil)
    .filter { $0.pathExtension == "jpg" }.sorted { $0.path < $1.path }
precondition(frames.count == 161)
let writer = try AVAssetWriter(outputURL:output,fileType:.mp4)
let settings: [String: Any] = [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey:1024,AVVideoHeightKey:576,
    AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:6500000,AVVideoMaxKeyFrameIntervalKey:20]
]
let stream = AVAssetWriterInput(mediaType:.video,outputSettings:settings)
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:stream,sourcePixelBufferAttributes:[
    kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String:1024, kCVPixelBufferHeightKey as String:576
])
writer.add(stream)
func check(_ ok:Bool) {
    if !ok {
        print(String(describing:writer.error))
        exit(1)
    }
}
check(writer.startWriting())
writer.startSession(atSourceTime:.zero)
let format = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
let timeline = frames + Array(repeating: frames.last!,count:12)
for (index,file) in timeline.enumerated() {
    while !stream.isReadyForMoreMediaData {
        check(writer.status == .writing)
        Thread.sleep(forTimeInterval:0.008)
    }
    autoreleasepool {
        let source = CGImageSourceCreateWithURL(file as CFURL,nil)!
        let frame = CGImageSourceCreateImageAtIndex(source,0,nil)!
        var buffer:CVPixelBuffer?
        check(CVPixelBufferPoolCreatePixelBuffer(nil,adaptor.pixelBufferPool!,&buffer) == kCVReturnSuccess)
        let buf=buffer!
        CVPixelBufferLockBaseAddress(buf,[])
        let context = CGContext(data:CVPixelBufferGetBaseAddress(buf),width:1024,height:576,
           bitsPerComponent:8,bytesPerRow:CVPixelBufferGetBytesPerRow(buf),
           space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:format)!
        context.draw(frame,in:CGRect(x:0,y:0,width:1024,height:576))
        CVPixelBufferUnlockBaseAddress(buf,[])
        check(adaptor.append(buf,withPresentationTime:CMTime(value:Int64(index),timescale:20)))
    }
}
stream.markAsFinished()
let done=DispatchSemaphore(value:0)
writer.finishWriting{done.signal()}
done.wait()
check(writer.status == .completed)
print("Wrote",output.path)
